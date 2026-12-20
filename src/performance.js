'use strict';
// Mutation revision lets derived view snapshots survive UI-only refreshes.
class RevisionMap extends Map {
 constructor(){super();this.revision=0;}
 set(key,value){super.set(key,value);this.revision++;return this;}
 delete(key){const changed=super.delete(key);if(changed)this.revision++;return changed;}
 clear(){if(this.size){super.clear();this.revision++;}}
}
// Share one pending write; requests arriving during IO get a trailing write.
// Each caller resolves only after a write covering its request, or rejects.
class SaveQueue {
 constructor(write){this.write=write;this.requested=0;this.completed=0;this.pending=null;}
 request(){
  const revision=++this.requested;
  const run=()=>{if(this.completed<revision)return this.start().then(run);};
  return (this.pending||this.start()).then(run);
 }
 transaction(write){
  const job=Promise.resolve(this.pending).catch(()=>{}).then(write);
  // A rejected transaction must not reject unrelated requests waiting to save.
  const barrier=job.catch(()=>{}).finally(()=>{if(this.pending===barrier)this.pending=null;});
  this.pending=barrier;
  return job;
 }
 start(){
  if(this.pending)return this.pending;
  this.pending=Promise.resolve().then(async()=>{
   while(this.completed<this.requested){
    const revision=this.requested;
    await this.write();
    this.completed=revision;
   }
  }).finally(()=>{if(this.pending===pending)this.pending=null;});
  const pending=this.pending;
  return pending;
 }
}
module.exports={RevisionMap,SaveQueue};
