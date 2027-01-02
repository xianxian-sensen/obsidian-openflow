package com.sensen.openflow.timeriver.core;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.UriPermission;
import android.database.Cursor;
import android.net.Uri;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;

/** Read-only OpenFlow state and a write-only batch payload transport over two SAF trees. */
public final class RiverStore {
    private static final String AUTHORITY = "com.android.externalstorage.documents";
    private static final String PLUGIN = "/.obsidian/plugins/openflow";
    private static final String DATA = PLUGIN + "/data.json";
    private static final String SPOOL = PLUGIN + "/spool";
    private static final String VAULT_KEY = "vault_tree";
    private static final String SPOOL_KEY = "spool_tree";
    private static final int READ = Intent.FLAG_GRANT_READ_URI_PERMISSION;
    private static final int WRITE = Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final int READ_WRITE = READ | WRITE;
    private static final int MAX_DATA_BYTES = 16 * 1024 * 1024;
    private static final Pattern BATCH_FILENAME = Pattern.compile("[0-9]{8}T[0-9]{6}-[0-9a-f]{32}\\.json");
    private static final DateTimeFormatter BATCH_TIME = DateTimeFormatter
            .ofPattern("uuuuMMdd'T'HHmmss", Locale.ROOT).withZone(ZoneOffset.UTC);
    private static final String[] DOCUMENT_COLUMNS = {Document.COLUMN_DOCUMENT_ID,
            Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_FLAGS};
    // Activity, service and receivers can each create a store. Serialize grant changes with I/O.
    private static final Object LOCK = new Object();

    private final ContentResolver resolver;
    private final SharedPreferences prefs;

    public RiverStore(Context context) {
        resolver = context.getContentResolver();
        prefs = context.getSharedPreferences("openflow_saf", Context.MODE_PRIVATE);
    }

    public Intent picker(boolean spool) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE)
                .addFlags((spool ? READ_WRITE : READ) | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION
                        | Intent.FLAG_GRANT_PREFIX_URI_PERMISSION);
        synchronized (LOCK) {
            Uri vault = storedTree(VAULT_KEY);
            if (vault != null && hasExactModes(vault, READ)) {
                String id = DocumentsContract.getTreeDocumentId(vault);
                intent.putExtra(DocumentsContract.EXTRA_INITIAL_URI,
                        DocumentsContract.buildDocumentUri(AUTHORITY, spool ? id + SPOOL : id));
            }
        }
        return intent;
    }

    public void accept(boolean spool, Intent result) throws Exception {
        synchronized (LOCK) {
            if (result == null || result.getData() == null) throw new IOException("未选择文件夹。");
            Uri selected = result.getData();
            String id = exactTreeId(selected);
            int wanted = spool ? READ_WRITE : READ;
            if ((result.getFlags() & wanted) != wanted) {
                throw new IOException(spool ? "spool 需要读写授权。" : "知识库需要读取授权。");
            }
            if (spool) {
                Uri vault = requireVault();
                if (!id.equals(DocumentsContract.getTreeDocumentId(vault) + SPOOL)) {
                    throw new IOException("请选择同一知识库下的 .obsidian/plugins/openflow/spool 文件夹。");
                }
                requireDocument(selected, id, "spool", true, Document.FLAG_DIR_SUPPORTS_CREATE);
            } else {
                if (id.endsWith(":")) throw new IOException("请选择知识库根文件夹，不是存储卷根目录。");
                requireDocument(selected, id + DATA, "data.json", false, 0);
            }

            Uri previousVault = storedTree(VAULT_KEY);
            Uri previousSpool = storedTree(SPOOL_KEY);
            int oldModes = persistedModes(selected);
            try {
                resolver.takePersistableUriPermission(selected, wanted);
                if (!spool && (persistedModes(selected) & WRITE) != 0) {
                    // The system picker may return a temporary write grant. Never persist it for vault.
                    resolver.releasePersistableUriPermission(selected, WRITE);
                }
                if (!hasExactModes(selected, wanted)) throw new IOException("系统未保存所需的文件夹权限。");
                SharedPreferences.Editor edit = prefs.edit();
                if (spool) {
                    edit.putString(SPOOL_KEY, selected.toString());
                } else {
                    edit.putString(VAULT_KEY, selected.toString());
                    if (!selected.equals(previousVault)) edit.remove(SPOOL_KEY);
                }
                if (!edit.commit()) {
                    restorePreferences(previousVault, previousSpool);
                    throw new IOException("保存文件夹授权设置失败。");
                }
            } catch (Exception e) {
                release(selected, persistedModes(selected) & ~oldModes);
                throw e;
            }
            if (spool) {
                if (!selected.equals(previousSpool)) releaseAll(previousSpool);
            } else if (!selected.equals(previousVault)) {
                if (!selected.equals(previousSpool)) releaseAll(previousSpool);
                releaseAll(previousVault);
            }
        }
    }

    public boolean hasVault() {
        synchronized (LOCK) {
            try { requireVault(); return true; }
            catch (IOException | RuntimeException e) { return false; }
        }
    }

    /** 当前已授权知识库的 document id（无需读取 data.json），用于补齐本地乐观快照。 */
    public String vaultId() {
        synchronized (LOCK) {
            Uri vault = storedTree(VAULT_KEY);
            return vault == null ? null : DocumentsContract.getTreeDocumentId(vault);
        }
    }

    public boolean hasSpool() {
        synchronized (LOCK) {
            try { requireSpool(requireVault()); return true; }
            catch (IOException | RuntimeException e) { return false; }
        }
    }

    /** Read only data.json. A caller can retain its last confirmed snapshot on error. */
    public RiverState read() throws Exception {
        synchronized (LOCK) {
            Uri vault = requireVault();
            String id = DocumentsContract.getTreeDocumentId(vault);
            for (int attempt = 0; ; attempt++) {
                try {
                    return parseState(readDataText(vault, id), id);
                } catch (JSONException | java.nio.charset.CharacterCodingException e) {
                    if (attempt == 2) throw e;
                    Thread.sleep(200);
                }
            }
        }
    }

    /** 插件对 spool 批次的处理回执（data.river.spoolAcks 中的一条）。 */
    public static final class Ack {
        public final String file;
        public final String status;
        public final String reason;
        public final long at;

        Ack(String file, String status, String reason, long at) {
            this.file = file;
            this.status = status;
            this.reason = reason;
            this.at = at;
        }
    }

    /** 读取 data.river.spoolAcks；旧版插件没有该字段时返回空列表。 */
    public List<Ack> readAcks() throws Exception {
        synchronized (LOCK) {
            Uri vault = requireVault();
            String id = DocumentsContract.getTreeDocumentId(vault);
            for (int attempt = 0; ; attempt++) {
                try {
                    return parseAcks(readDataText(vault, id));
                } catch (JSONException | java.nio.charset.CharacterCodingException e) {
                    if (attempt == 2) throw e;
                    Thread.sleep(200);
                }
            }
        }
    }

    private String readDataText(Uri vault, String id) throws IOException {
        Uri data = requireDocument(vault, id + DATA, "data.json", false, 0);
        return readUtf8(data);
    }

    static List<Ack> parseAcks(String text) throws JSONException {
        JSONTokener tokener = new JSONTokener(text);
        Object root = tokener.nextValue();
        if (!(root instanceof JSONObject) || tokener.nextClean() != 0 || tokener.more()) {
            throw new JSONException("OpenFlow data.json 不是 JSON 对象。");
        }
        JSONObject data = ((JSONObject) root).optJSONObject("data");
        JSONObject river = data == null ? null : data.optJSONObject("river");
        JSONArray array = river == null ? null : river.optJSONArray("spoolAcks");
        if (array == null || array.length() == 0) return Collections.emptyList();
        List<Ack> out = new ArrayList<>();
        for (int i = 0; i < array.length(); i++) {
            JSONObject item = array.optJSONObject(i);
            if (item == null) continue;
            String file = item.optString("file", "");
            String status = item.optString("status", "");
            if (file.isEmpty() || status.isEmpty()) continue;
            out.add(new Ack(file, status, item.optString("reason", ""), item.optLong("at", 0L)));
        }
        return out;
    }

    static RiverState parseState(String text, String vaultId) throws JSONException {
        JSONTokener tokener = new JSONTokener(text);
        Object root = tokener.nextValue();
        if (!(root instanceof JSONObject) || tokener.nextClean() != 0 || tokener.more()) {
            throw new JSONException("OpenFlow data.json 不是 JSON 对象。");
        }
        JSONObject data = ((JSONObject) root).optJSONObject("data");
        JSONObject river = data == null ? null : data.optJSONObject("river");
        JSONArray categories = river == null ? null : river.optJSONArray("categories");
        String selected = river == null ? "" : river.optString("selectedCategory", "");
        return RiverState.fromRunning(river == null ? null : river.optJSONObject("running"), vaultId, categories, selected);
    }

    /** Enqueue one explicit operation; the caller supplies its confirmed snapshot, not a reread. */
    public String enqueue(String op, long at, RiverState expected) throws Exception {
        if (!("pause".equals(op) || "resume".equals(op) || "stop".equals(op))) {
            throw new IllegalArgumentException("只允许暂停、继续或停止当前计时。");
        }
        if (expected == null || expected.start == 0 || RiverState.timestamp(at) == 0) {
            throw new IllegalArgumentException("缺少有效的当前计时或操作时间。");
        }
        if (("pause".equals(op) && expected.pausedAt != 0)
                || ("resume".equals(op) && expected.pausedAt == 0)) {
            throw new IllegalArgumentException("操作与当前计时状态不符。");
        }
        synchronized (LOCK) {
            Uri vault = requireVault();
            if (!DocumentsContract.getTreeDocumentId(vault).equals(expected.vaultId)) {
                throw new IOException("知识库已切换，请刷新计时后再操作。");
            }
            Uri spool = requireSpool(vault);
            String spoolId = DocumentsContract.getTreeDocumentId(spool);
            Uri parent = requireDocument(spool, spoolId, "spool", true, Document.FLAG_DIR_SUPPORTS_CREATE);

            Instant created = Instant.now();
            String rid = UUID.randomUUID().toString();
            JSONObject operation = new JSONObject().put("op", op).put("at", at).put("rid", rid)
                    .put("expectedStart", expected.start)
                    .put("expectedPausedAt", expected.pausedAt == 0 ? JSONObject.NULL : Long.valueOf(expected.pausedAt));
            return publishBatch(spool, parent, spoolId, created, rid, operation);
        }
    }

    /** App 独立开始一段河流：只写 spool start 操作，插件在空闲时消费并落盘。 */
    public String enqueueStart(String name, String category, long at) throws Exception {
        String text = name == null ? "" : name.trim();
        if (text.isEmpty()) throw new IllegalArgumentException("请填写在做什么。");
        if (text.length() > 80) throw new IllegalArgumentException("名称最多 80 个字。");
        String cat = category == null ? "" : category.trim();
        if (cat.length() > 30) throw new IllegalArgumentException("分类最多 30 个字。");
        if (RiverState.timestamp(at) == 0) throw new IllegalArgumentException("缺少有效的开始时间。");
        synchronized (LOCK) {
            Uri vault = requireVault();
            Uri spool = requireSpool(vault);
            String spoolId = DocumentsContract.getTreeDocumentId(spool);
            Uri parent = requireDocument(spool, spoolId, "spool", true, Document.FLAG_DIR_SUPPORTS_CREATE);
            Instant created = Instant.now();
            String rid = UUID.randomUUID().toString();
            JSONObject operation = new JSONObject().put("op", "start").put("at", at).put("rid", rid)
                    .put("name", text).put("category", cat);
            return publishBatch(spool, parent, spoolId, created, rid, operation);
        }
    }

    private String publishBatch(Uri spool, Uri parent, String spoolId, Instant created, String rid,
                                JSONObject operation) throws Exception {
        String base = BATCH_TIME.format(created) + "-" + rid.replace("-", "");
        String partName = base + ".part";
        String fileName = base + ".json";
        byte[] content = new JSONObject().put("v", 1).put("created", created.toString())
                .put("ops", new JSONArray().put(operation)).put("records", new JSONArray())
                .toString().getBytes(StandardCharsets.UTF_8);

        // application/octet-stream prevents the system provider adding a .json suffix to .part.
        Uri part = DocumentsContract.createDocument(resolver, parent, "application/octet-stream", partName);
        requireReturnedDocument(spool, part, spoolId + "/" + partName);
        try (OutputStream out = resolver.openOutputStream(part, "wt")) {
            if (out == null) throw new IOException("无法打开 spool 临时批次。");
            out.write(content);
        }
        // A failed write leaves an ignored .part file; never fall back to writing a .json directly.
        Uri published = DocumentsContract.renameDocument(resolver, part, fileName);
        requireReturnedDocument(spool, published, spoolId + "/" + fileName);
        return fileName;
    }

    /** True only if the batch still exists; false is a deletion receipt, not a success proof. */
    public boolean pending(String filename) throws Exception {
        if (filename == null || !BATCH_FILENAME.matcher(filename).matches()) {
            throw new IllegalArgumentException("批次文件名无效。");
        }
        synchronized (LOCK) {
            Uri spool = requireSpool(requireVault());
            String id = DocumentsContract.getTreeDocumentId(spool);
            requireDocument(spool, id, "spool", true, 0);
            Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(spool, id);
            try (Cursor cursor = resolver.query(children, DOCUMENT_COLUMNS, null, null, null)) {
                requireCompleteCursor(cursor);
                String expected = id + "/" + filename;
                while (cursor.moveToNext()) {
                    boolean sameId = expected.equals(cursor.getString(0));
                    boolean sameName = filename.equals(cursor.getString(1));
                    if (!sameId && !sameName) continue;
                    String mime = cursor.getString(2);
                    if (!sameId || !sameName || mime == null || Document.MIME_TYPE_DIR.equals(mime)) {
                        throw new IOException("spool 批次不是预期的文件。");
                    }
                    return true;
                }
            }
            return false;
        }
    }

    private Uri requireVault() throws IOException {
        Uri vault = storedTree(VAULT_KEY);
        if (vault == null || !hasExactModes(vault, READ)) throw new IOException("请先授权知识库根文件夹（只读）。");
        return vault;
    }

    private Uri requireSpool(Uri vault) throws IOException {
        Uri spool = storedTree(SPOOL_KEY);
        if (spool == null || !hasExactModes(spool, READ_WRITE)
                || !DocumentsContract.getTreeDocumentId(spool).equals(DocumentsContract.getTreeDocumentId(vault) + SPOOL)) {
            throw new IOException("请授权同一知识库下的 .obsidian/plugins/openflow/spool 文件夹（读写）。");
        }
        return spool;
    }

    private Uri storedTree(String key) {
        String value = prefs.getString(key, null);
        if (value == null) return null;
        Uri uri = Uri.parse(value);
        try { exactTreeId(uri); return uri; }
        catch (IOException e) { return null; }
    }

    private static String exactTreeId(Uri uri) throws IOException {
        // Only Android's filesystem provider has the document-ID convention needed here.
        if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()) || !AUTHORITY.equals(uri.getAuthority())
                || !DocumentsContract.isTreeUri(uri)) {
            throw new IOException("请选择 Android 本机存储中的文件夹。");
        }
        String id = DocumentsContract.getTreeDocumentId(uri);
        if (!uri.equals(DocumentsContract.buildTreeDocumentUri(AUTHORITY, id))) {
            throw new IOException("系统返回的不是标准文件夹授权。");
        }
        int colon = id.indexOf(':');
        if (colon <= 0 || !id.substring(0, colon).matches("[A-Za-z0-9_-]+")) {
            throw new IOException("存储卷标识无效。");
        }
        String relative = id.substring(colon + 1);
        if (!relative.isEmpty()) {
            for (String folder : relative.split("/", -1)) {
                if (folder.isEmpty() || ".".equals(folder) || "..".equals(folder) || folder.indexOf('\0') >= 0) {
                    throw new IOException("文件夹路径无效。");
                }
            }
        }
        return id;
    }

    private Uri requireDocument(Uri tree, String id, String name, boolean directory, int flags) throws IOException {
        Uri uri = DocumentsContract.buildDocumentUriUsingTree(tree, id);
        try (Cursor cursor = resolver.query(uri, DOCUMENT_COLUMNS, null, null, null)) {
            requireCompleteCursor(cursor);
            if (cursor.moveToFirst() && id.equals(cursor.getString(0)) && name.equals(cursor.getString(1))) {
                String mime = cursor.getString(2);
                if (mime != null && directory == Document.MIME_TYPE_DIR.equals(mime)
                        && (cursor.getInt(3) & flags) == flags && !cursor.moveToNext()) return uri;
            }
        }
        throw new IOException(directory ? "spool 文件夹不存在或不可写。" : "未找到 .obsidian/plugins/openflow/data.json，请选择包含它的知识库根文件夹。");
    }

    private static void requireCompleteCursor(Cursor cursor) throws IOException {
        if (cursor == null) throw new IOException("系统未返回文件信息。");
        Bundle extras = cursor.getExtras();
        if (extras != null && (extras.getBoolean(DocumentsContract.EXTRA_LOADING, false)
                || extras.containsKey(DocumentsContract.EXTRA_ERROR))) {
            throw new IOException("系统未返回完整的文件信息。");
        }
    }

    private static void requireReturnedDocument(Uri tree, Uri returned, String id) throws IOException {
        if (!DocumentsContract.buildDocumentUriUsingTree(tree, id).equals(returned)) {
            throw new IOException("系统未确认预期的 spool 文件名。");
        }
    }

    private String readUtf8(Uri uri) throws IOException {
        try (InputStream in = resolver.openInputStream(uri)) {
            if (in == null) throw new IOException("无法读取 OpenFlow data.json。");
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] chunk = new byte[8192];
            for (int n; (n = in.read(chunk)) != -1; ) {
                if (n > MAX_DATA_BYTES - bytes.size()) throw new IOException("OpenFlow data.json 超过读取上限。");
                bytes.write(chunk, 0, n);
            }
            return StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes.toByteArray())).toString();
        }
    }

    private int persistedModes(Uri uri) {
        int modes = 0;
        for (UriPermission grant : resolver.getPersistedUriPermissions()) {
            if (!uri.equals(grant.getUri())) continue;
            if (grant.isReadPermission()) modes |= READ;
            if (grant.isWritePermission()) modes |= WRITE;
        }
        return modes;
    }

    private boolean hasExactModes(Uri uri, int modes) { return persistedModes(uri) == modes; }

    private void restorePreferences(Uri vault, Uri spool) {
        prefs.edit().putString(VAULT_KEY, vault == null ? null : vault.toString())
                .putString(SPOOL_KEY, spool == null ? null : spool.toString()).commit();
    }

    private void releaseAll(Uri uri) {
        if (uri != null) release(uri, persistedModes(uri));
    }

    private void release(Uri uri, int modes) {
        if (modes == 0) return;
        try { resolver.releasePersistableUriPermission(uri, modes); }
        catch (SecurityException ignored) { /* The grant has already been revoked. */ }
    }
}
