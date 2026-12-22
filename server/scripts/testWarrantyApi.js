const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { connectTests } = require('./f16DevDatabase');
const User = require('../src/models/User');
const Task = require('../src/models/TransportTask');
const Claim = require('../src/models/WarrantyClaim');
const Evidence = require('../src/models/WarrantyEvidence');
const Cases = require('../src/modules/intake/RepairCase');
const { createWarrantyRouter } = require('../src/routes/warrantyRoutes');
const { createIntakeRouter } = require('../src/modules/intake/routes');
const createExecutionRouter = require('../src/modules/execution/routes');
const { createTransportRouter } = require('../src/routes/transportRoutes');
const authenticate = require('../src/middleware/authMiddleware');
const authorize = require('../src/middleware/authorizeRoles');
const Invoice = require('../test/fixtures/f16-f7/models/Invoice');
const { createInvoice } = require('../test/fixtures/f16-f7/controllers/invoiceController');
const express = require('express');
const serverIds = [], userIds = [], taskIds = [], roots = [], claimIds = [], childIds = [];
const prefix = `F16-TEST-${randomUUID().slice(0,8)}`;
let server, base, connected = false, count = 0;
const roles = ['Customer','Customer','Manager','Admin','Technician','Technician','Inventory Officer','Delivery Staff','Customer','Customer'];
const tokens = [];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=','base64');
const pass = name => { console.log(`PASS: ${name}`); count++; };
const valid = { fault:'The same charging fault has returned.', followupMethod:'Walk-in' };
function createForm(caseId, patch = {}, files = [{data:png,mime:'image/png',name:'fault.png'}]) {
  const form = new FormData();form.append('claim',JSON.stringify({ originalCase:String(caseId), ...valid, ...patch }));
  for(const f of files)form.append('evidence',new Blob([f.data],{type:f.mime}),f.name);
  return form;
}
async function raw(method,path,body,actor=0) {
  const headers={};if(actor!==null)headers.Authorization=`Bearer ${typeof actor==='number'?tokens[actor]:actor}`;
  if(body && !(body instanceof FormData))headers['Content-Type']='application/json';
  return fetch(base+path,{method,headers,body:body instanceof FormData?body:body===undefined?undefined:JSON.stringify(body)});
}
async function call(method,path,body,actor=0,status=200) {
  const res=await raw(method,path,body,actor);const data=await res.json();
  assert.equal(res.status,status,`${method} ${path}: ${JSON.stringify(data)}`);return data;
}
const at = milliseconds => new Date(Date.now()+milliseconds);
async function fixture(index, modify = () => {}) {
  const caseId=new mongoose.Types.ObjectId(),taskId=new mongoose.Types.ObjectId(),delivered=at(-2*86400000),closed=at(-3*86400000);
  roots.push(caseId);taskIds.push(taskId);
  const q={version:1,status:'Accepted',scope:'Replace charging port and verify charging',total:1500,items:[{description:'Charging port',type:'Part',quantity:1,unitPrice:1000},{description:'Port labour',type:'Labour',quantity:1,unitPrice:500}],warrantyTerms:'30 days on charging-port repair workmanship. New physical damage excluded.',warrantyDurationDays:30,createdAt:at(-5*86400000),validUntil:at(30*86400000),issuedBy:userIds[2],respondedBy:userIds[0],respondedAt:at(-4*86400000),decisionSource:'Customer portal'};
  const record={_id:caseId,caseNumber:`${prefix}-${index}`,customerUser:userIds[0],customer:{name:'F16 Test Customer',email:'private-owner@example.test'},device:{category:'Mobile phone',brand:'Demo',model:'Warranty phone',serialNumber:`${prefix}-${index}`,accessories:['Charger'],reportedFaults:'Charging failure'},intake:{method:'Walk-in',receivedAt:at(-6*86400000),physicalCondition:'Good'},diagnosis:{findings:'Port faulty'},status:'Ready for return',quotations:[q],execution:{outcome:'Repaired',progress:100,tasks:[{id:'initial',title:'Replace charging port',status:'Done'}],checks:['Power-on and charging','Core functionality','Final visual inspection'].map(name=>({name,result:'Pass',notes:'Original verified'})),workRevision:1,checksWorkRevision:1,checksQuotationVersion:1,closedAt:closed,readyForReturnAt:closed},transport:{returnDeliveredAt:delivered,returnTask:taskId,deliveredOutcome:'Repaired',quotationVersion:1,warrantyTerms:q.warrantyTerms,warrantyDurationDays:30,repairScope:q.scope},__v:0};
  const task={_id:taskId,customer:userIds[0],type:'RepairReturn',sourceFamily:'Repair',sourceId:caseId,sourceLabel:record.caseNumber,deviceLabel:'Demo Warranty phone',contact:{name:'F16 Test Customer',phone:'01000000000'},location:{latitude:23.8103,longitude:90.4125,address:'Labelled test address',confirmed:true},status:'Completed',active:true,assignedTo:userIds[7],completedBy:userIds[7],completedAt:delivered};
  modify(record,task);
  await mongoose.connection.db.collection('repaircases').insertOne(record);
  await new Task(task).save();return caseId;
}
async function create(index, patch = {}, actor=0) {
  const data=await call('POST','/api/warranty-claims',createForm(roots[index],patch),actor,201);
  claimIds.push(new mongoose.Types.ObjectId(data.claim._id));return data.claim;
}
function reviewBody(claim, patch={}) { return {expectedVersion:claim.__v,decision:'Covered',reason:'Same workmanship fault within agreed coverage.',scopeAssessment:'Recurrence of the original port repair.',withinOriginalScope:true,coveredScope:'Correct original charging-port workmanship',coveredItemIndices:[0,1],...patch}; }
async function review(claim, patch={}, actor=2) { const result=(await call('POST',`/api/warranty-claims/${claim._id}/review`,reviewBody(claim,patch),actor)).claim;childIds.push(new mongoose.Types.ObjectId(result.followUpCase));return result; }
async function followup(id, actor=2) { return call('GET',`/api/cases/${id}`,undefined,actor); }
async function prepare(claim, price = 0) {
  let child=await followup(claim.followUpCase);
  child=await call('PATCH',`/api/cases/${child._id}`,{expectedVersion:child.__v,intake:{receivedAt:new Date().toISOString(),physicalCondition:'Device arrived, no new damage'},diagnosis:{findings:'Original port joint loosened',recommendedWork:'Correct charging port'},status:'Assessing'},2);
  const items=[{description:'Charging port',type:'Part',quantity:1,unitPrice:price},{description:'Port labour',type:'Labour',quantity:1,unitPrice:0}];
  return {child,items,quote:{expectedVersion:child.__v,items,scope:'Correct charging port workmanship',warrantyTerms:'Original warranty continues; no automatic extension.',warrantyDurationDays:0,validUntil:at(7*86400000).toISOString()}};
}
async function acceptAndAssign(child, actor=4) {
  child=await call('POST',`/api/cases/${child._id}/quotation/1/respond`,{expectedVersion:child.__v,decision:'Accepted',reason:'Approve the quoted follow-up work'},0);
  child=await call('PATCH',`/api/execution/cases/${child._id}/assignment`,{expectedVersion:child.__v,technicianId:String(userIds[actor])},2);
  return child;
}
async function work(child, notes='Corrected port connection') {
  return call('PATCH',`/api/execution/cases/${child._id}/work`,{expectedVersion:child.__v,execution:{progress:100,workNotes:notes,delayReason:'',tasks:[{...(child.execution.tasks?.[0]?.id?{id:child.execution.tasks[0].id}:{}),title:'Correct port joint',status:'Done',notes,blockedReason:''}]}},4);
}
async function inspect(child, failed=false) {
  return call('PATCH',`/api/execution/cases/${child._id}/quality`,{expectedVersion:child.__v,checks:['Power-on and charging','Core functionality','Final visual inspection'].map((name,i)=>({name,result:failed&&i===0?'Fail':'Pass',notes:failed&&i===0?'Still intermittent':'Retested successfully'}))},4);
}
async function main() {
  await connectTests();connected=true;
  await Promise.all([User.init(),Task.init(),Cases.init(),Claim.init(),Evidence.init(),Invoice.init()]);
  for(let i=0;i<roles.length;i++) {
    const u=await User.create({fullName:`F16 Test ${i}`,email:`${prefix}-${i}@example.test`,phone:'01000000000',password:'test-hash-not-a-login',authProvider:'local',acceptedTerms:true,role:roles[i],isEmailVerified:i!==8,isActive:i!==9});userIds.push(u._id);
    tokens.push(jwt.sign({id:String(u._id),role:i===6?'Admin':roles[i]},process.env.JWT_SECRET,{expiresIn:'1h'}));
  }
  for(let i=0;i<20;i++)await fixture(i,(c,t)=>{
    if(i===2){c.customerUser=userIds[1];t.customer=userIds[1];}
    if(i===3){c.transport.deliveredOutcome='QuotationRejected';c.execution.outcome='Unsuccessful';}
    if(i===4)t.status='Pending';
    if(i===5){c.transport.returnDeliveredAt=at(-40*86400000);t.completedAt=c.transport.returnDeliveredAt;c.execution.closedAt=at(-41*86400000);c.execution.readyForReturnAt=c.execution.closedAt;}
    if(i===6){delete c.transport.warrantyDurationDays;delete c.quotations[0].warrantyDurationDays;}
    if(i===7)c.execution.checks[0].result='Fail';
  });
  const app=express();app.use(express.json());
  app.use('/api/warranty-claims',createWarrantyRouter());app.use('/api/cases',createIntakeRouter());app.use('/api/execution',createExecutionRouter());app.use('/api/transport',createTransportRouter());
  app.post('/reference/f7/invoices',authenticate,authorize('Manager','Admin'),createInvoice);
  app.use((err,_req,res,_next)=>res.status(err.statusCode||err.status||500).json({message:err.message}));
  server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));base=`http://127.0.0.1:${server.address().port}`;
  const root='/api/warranty-claims';const fake=String(new mongoose.Types.ObjectId());
  for(const [method,path]of [['GET',root],['GET',root+'/options'],['GET',root+'/'+fake],['GET',root+'/'+fake+'/evidence/0'],['POST',root],['POST',root+'/'+fake+'/review'],['POST',root+'/'+fake+'/withdraw'],['POST',root+'/'+fake+'/close']])await call(method,path,undefined,null,401);
  await call('GET',root,undefined,'invalid',401);pass('all warranty endpoints require shared authentication');
  for(const who of [6,7,8,9])await call('GET',root,undefined,who,403);
  await call('GET',root+'/options',undefined,2,403);pass('live roles override forged claims; unrelated, inactive and unverified accounts are blocked');
  const opts=await call('GET',root+'/options?limit=50');assert.ok(opts.options.some(o=>String(o._id)===String(roots[0])&&o.eligible));assert.ok(!opts.options.some(o=>String(o._id)===String(roots[2])));
  assert.ok(opts.options.filter(o=>[3,4,7].some(i=>String(roots[i])===String(o._id))).every(o=>!o.eligible));assert.ok(!JSON.stringify(opts).includes('private-owner'));assert.ok(!JSON.stringify(opts).includes('conditionPhotos'));pass('options use only the owner\'s repaired deliveries and omit unrelated private data');
  for(const q of ['page=0','limit=51','status=Approved','customer=forged','page=1e2'])await call('GET',root+'?'+q,undefined,0,400);
  await call('GET',root+'/options?status=Resolved',undefined,0,400);pass('history and delivery options validate bounded pagination and filters');
  for(const patch of [{customer:String(userIds[1])},{status:'Resolved'},{submittedAt:new Date().toISOString()},{followupMethod:'Courier'},{fault:''}])await call('POST',root,createForm(roots[0],patch),0,400);
  await call('POST',root,createForm(roots[0],{},[]),0,400);
  await call('POST',root,createForm(roots[0],{},[{data:Buffer.from('<svg/>'),mime:'image/png',name:'fake.png'}]),0,400);
  await call('POST',root,createForm(roots[0],{},[{data:Buffer.alloc(2*1024*1024+1),mime:'image/png',name:'large.png'}]),0,400);
  pass('required evidence, image limits and strict payloads reject forged identities and audit fields');
  for(const i of [2,3,4,7])await call('POST',root,createForm(roots[i]),0,i===2?404:409);
  await call('POST',root,createForm(fake),0,404);await call('POST',root,createForm('bad'),0,400);pass('foreign, missing, malformed, unrepaired and unverified delivery sources cannot create claims');
  const raced=await Promise.all([raw('POST',root,createForm(roots[0])),raw('POST',root,createForm(roots[0]))]);
  assert.deepEqual(raced.map(x=>x.status).sort(),[201,409]);let c=(await raced.find(x=>x.status===201).json()).claim;claimIds.push(new mongoose.Types.ObjectId(c._id));assert.equal(c.source.quotationTotal,1500);assert.ok(c.submittedAt);pass('competing submissions create one claim with an immutable server-owned repair snapshot');
  await call('GET',root+'/'+c._id,undefined,1,404);await call('GET',root+'/'+c._id+'/evidence/0',undefined,1,404);
  assert.equal((await call('GET',root,undefined,1)).total,0);pass('another customer cannot read claim details, evidence or history');
  const image=await raw('GET',root+'/'+c._id+'/evidence/0');assert.equal(image.status,200);assert.equal(image.headers.get('content-type'),'image/png');assert.equal(image.headers.get('cache-control'),'private, no-store');assert.deepEqual(Buffer.from(await image.arrayBuffer()),png);
  assert.ok(!JSON.stringify(await call('GET',root+'/'+c._id)).includes(png.toString('base64')));pass('evidence bytes require scoped authentication and are excluded from JSON responses');
  for(const who of [0,4,6,7])await call('POST',root+'/'+c._id+'/review',reviewBody(c),who,403);
  for(const patch of [{agreedDurationDays:365},{withinOriginalScope:false},{coveredItemIndices:[]},{reason:''},{reviewedBy:String(userIds[3])}])await call('POST',root+'/'+c._id+'/review',reviewBody(c,patch),2,400);
  assert.equal(await Cases.countDocuments({'warrantyFollowup.claimId':c._id}),0);pass('only Manager/Admin review; invalid coverage cannot create a follow-up');
  const before=await mongoose.connection.db.collection('repaircases').findOne({_id:roots[0]});
  c=await review(c);const child=await followup(c.followUpCase);assert.equal(child.status,'Submitted');assert.equal(child.quotations.length,0);assert.equal(child.intake.receivedAt,undefined);assert.equal(child.warrantyFollowup.mode,'Covered');assert.ok(child.warrantyFollowup.coveredItems.every(i=>i.unitPrice===0));
  const after=await mongoose.connection.db.collection('repaircases').findOne({_id:roots[0]});assert.deepEqual(after.quotations,before.quotations);assert.deepEqual(after.execution,before.execution);assert.deepEqual(after.transport,before.transport);pass('coverage creates a linked unreceived follow-up with waived items and preserves the original repair');
  await call('POST',root+'/'+c._id+'/review',reviewBody(c),2,409);await call('POST',root,createForm(roots[0]),0,409);pass('repeat review and a second active claim cannot duplicate follow-up work');
  await call('PATCH','/api/execution/cases/'+child._id+'/assignment',{expectedVersion:child.__v,technicianId:String(userIds[4])},2,409);
  await call('POST',root+'/'+c._id+'/close',{expectedVersion:c.__v,expectedFollowUpVersion:child.__v,explanation:'Customer not proceeding',notProceedingConfirmed:true},2,200);
  // NotProceeding is an honest closure for an unstarted case, never a repaired resolution.
  let closed=(await call('GET',root+'/'+c._id)).claim;assert.equal(closed.status,'Closed');assert.equal(closed.finalOutcome,'NotProceeding');assert.equal((await followup(c.followUpCase)).status,'Closed - not proceeding');
  pass('unstarted work cannot execute; early closure is explicitly NotProceeding rather than Repaired');
  c=await review(await create(1));const prep=await prepare(c);let f=prep.child;
  const charged=structuredClone(prep.quote);charged.items[0].unitPrice=100;
  await call('POST','/api/cases/'+f._id+'/quotation',charged,2,400);
  await call('POST','/api/cases/'+f._id+'/quotation',{...prep.quote,items:[prep.items[1]]},2,400);pass('the actual F1 quotation API blocks charging or removing covered original work');
  f=await call('POST','/api/cases/'+f._id+'/quotation',prep.quote,2);assert.equal(f.quotations.at(-1).status,'Pending');assert.equal(f.quotations.at(-1).total,0);
  await call('PATCH','/api/execution/cases/'+f._id+'/assignment',{expectedVersion:f.__v,technicianId:String(userIds[4])},2,409);
  await call('POST','/api/cases/'+f._id+'/quotation/1/respond',{expectedVersion:f.__v,decision:'Accepted'},1,404);pass('covered work still needs centre receipt and the owning customer\'s normal quotation acceptance');
  f=await call('POST','/api/cases/'+f._id+'/quotation/1/respond',{expectedVersion:f.__v,decision:'Accepted'},0);
  const invoice=await call('POST','/reference/f7/invoices',{repairCaseId:f._id,quotationVersion:1},2,201);assert.equal(invoice.invoice.totalAmountPaisa,0);assert.equal(invoice.invoice.outstandingAmountPaisa,0);assert.equal(invoice.invoice.status,'Paid');pass('the actual reference F7 invoicing controller produces a zero-balance Paid invoice for waived work');
  f=await call('PATCH','/api/execution/cases/'+f._id+'/assignment',{expectedVersion:f.__v,technicianId:String(userIds[4])},2);
  assert.equal((await call('GET',root+'/'+c._id,undefined,4)).claim._id,c._id);await call('GET',root+'/'+String(claimIds[0]),undefined,4,404);await call('GET',root+'/'+c._id,undefined,5,404);await call('GET',root+'/'+c._id+'/evidence/0',undefined,5,404);await call('GET','/api/execution/cases/'+f._id,undefined,5,404);pass('only the currently assigned technician can access follow-up work and claim evidence');
  f=await work(f);f=await inspect(f,true);await call('PATCH','/api/execution/cases/'+f._id+'/outcome',{expectedVersion:f.__v,outcome:'Repaired'},4,409);
  await call('POST',root+'/'+c._id+'/close',{expectedVersion:c.__v,expectedFollowUpVersion:f.__v,explanation:'Must not pass failed work'},2,409);pass('failed quality checks block both repair success and claim resolution');
  f=await work(f,'Resoldered port and corrected intermittent connection');f=await inspect(f);assert.ok(f.execution.checkHistory.some(h=>h.checks.some(check=>check.result==='Fail')));
  f=await call('PATCH','/api/execution/cases/'+f._id+'/outcome',{expectedVersion:f.__v,outcome:'Repaired'},4);assert.equal(f.status,'Ready for return');pass('follow-up correction and repeat testing use actual F5 work and quality APIs while preserving failed tests');
  await call('POST',root+'/'+c._id+'/close',{expectedVersion:c.__v,expectedFollowUpVersion:f.__v-1,explanation:'Stale form'},2,409);
  closed=(await call('POST',root+'/'+c._id+'/close',{expectedVersion:c.__v,expectedFollowUpVersion:f.__v,explanation:'Charging fault corrected and all current checks passed.'},2)).claim;
  assert.equal(closed.status,'Resolved');assert.equal(closed.finalOutcome,'Repaired');assert.equal(closed.resolution.quotationTotal,0);assert.equal(closed.active,false);
  await call('POST',root+'/'+c._id+'/close',{expectedVersion:closed.__v,expectedFollowUpVersion:f.__v,explanation:'Repeat'},2,409);
  assert.equal((await call('GET',root+'/'+c._id)).claim.finalOutcome,'Repaired');pass('final outcomes come from verified F5 work, reject stale/repeated closure and remain visible to the owner');
  await call('POST',root,createForm(roots[1]),0,409);
  const transport=(await call('POST','/api/transport',{type:'RepairReturn',sourceId:f._id,contact:{name:'F16 Test Customer',phone:'01000000000'},location:{latitude:23.8,longitude:90.4,address:'Labelled follow-up delivery',confirmed:true}},0,201)).task;taskIds.push(new mongoose.Types.ObjectId(transport._id));pass('a completed follow-up with a zero-balance invoice can enter the existing F15 return workflow');
  let expired=await create(5);await call('POST',root+'/'+expired._id+'/review',reviewBody(expired),2,409);
  expired=await review(expired,{decision:'NotCovered',coveredItemIndices:[],coveredScope:'',reason:'The claim was filed after the agreed 30-day period.'},3);assert.equal(expired.assessment.decision,'NotCovered');assert.equal(expired.followup.status,'Submitted');pass('expired claims receive a reasoned NotCovered decision and a separate unapproved quotation request');
  const paidPrep=await prepare(expired,700);let paid=await call('POST','/api/cases/'+paidPrep.child._id+'/quotation',paidPrep.quote,2);assert.equal(paid.quotations.at(-1).total,700);assert.equal(paid.status,'Awaiting approval');await call('PATCH','/api/execution/cases/'+paid._id+'/assignment',{expectedVersion:paid.__v,technicianId:String(userIds[4])},2,409);pass('uncovered work carries its own new chargeable quotation and cannot start before acceptance');
  let legacy=await create(6);await call('POST',root+'/'+legacy._id+'/review',reviewBody(legacy),2,400);
  legacy=await review(legacy,{agreedDurationDays:30,durationBasis:'Original delivered terms explicitly state 30 days.',existingTermsConfirmed:true});assert.equal(legacy.assessment.agreedDurationDays,30);pass('legacy text-only terms require an audited, explicitly confirmed duration instead of a fabricated default');
  let withdraw=await create(8);await call('POST',root+'/'+withdraw._id+'/withdraw',{expectedVersion:withdraw.__v,reason:'Withdraw'},1,404);
  withdraw=(await call('POST',root+'/'+withdraw._id+'/withdraw',{expectedVersion:withdraw.__v,reason:'Submitted wrong fault description'},0)).claim;assert.equal(withdraw.status,'Withdrawn');assert.equal(withdraw.active,false);await create(8);pass('owners can withdraw only unreviewed claims and history survives a subsequent request');
  const concurrent=await create(9);const reviews=await Promise.all([raw('POST',root+'/'+concurrent._id+'/review',reviewBody(concurrent),2),raw('POST',root+'/'+concurrent._id+'/review',reviewBody(concurrent),3)]);assert.deepEqual(reviews.map(x=>x.status).sort(),[200,409]);const unique=await Cases.find({'warrantyFollowup.claimId':new mongoose.Types.ObjectId(concurrent._id)}).lean();assert.equal(unique.length,1);childIds.push(unique[0]._id);pass('competing coverage decisions create one linked repair and preserve one decision');
  const rollback=await create(10), save=Claim.prototype.save;
  Claim.prototype.save=function(...args){if(String(this._id)===rollback._id&&this.status==='FollowUp')throw new Error('Simulated decision save failure');return save.apply(this,args);};
  try{await call('POST',root+'/'+rollback._id+'/review',reviewBody(rollback),2,500);}finally{Claim.prototype.save=save;}
  assert.equal(await Cases.countDocuments({'warrantyFollowup.claimId':new mongoose.Types.ObjectId(rollback._id)}),0);assert.equal((await Claim.findById(rollback._id)).status,'Submitted');pass('a failed coverage decision rolls back follow-up creation and claim changes together');
  const sourceChange=await create(11);await mongoose.connection.db.collection('repaircases').updateOne({_id:roots[11]},{$set:{'transport.warrantyTerms':'Changed'}});await call('POST',root+'/'+sourceChange._id+'/review',reviewBody(sourceChange),2,409);pass('changed original delivery/coverage sources cannot silently overwrite a submitted snapshot');
  await User.updateOne({_id:userIds[2]},{$set:{role:'Inventory Officer'}});await call('GET',root,undefined,2,403);
  await User.updateOne({_id:userIds[2]},{$set:{role:'Manager',isActive:false}});await call('GET',root,undefined,2,403);pass('database role changes and deactivation immediately block existing staff tokens');
  const page=await call('GET',root+'?limit=1&status=Resolved');assert.equal(page.claims.length,1);assert.ok(page.total>=1);assert.equal(page.claims[0].status,'Resolved');pass('claim history preserves final outcomes with deterministic bounded pagination');
  console.log(`All ${count} warranty API/workflow checks passed.`);
}
main().catch(error=>{console.error('TEST FAILED:',error.message);process.exitCode=1;}).finally(async()=>{
  try {
    if(server)await new Promise(resolve=>server.close(resolve));
    if(connected){
      // Every cleanup filter is restricted to this run's generated customer/case identifiers.
      const claims=await Claim.find({customer:{$in:userIds}}).select('_id followUpCase').lean();
      const allClaims=claims.map(c=>c._id),allChildren=claims.map(c=>c.followUpCase).filter(Boolean);
      await Evidence.deleteMany({claim:{$in:allClaims}});await Claim.deleteMany({_id:{$in:allClaims}});
      await Invoice.deleteMany({repairCase:{$in:allChildren}});await Task.deleteMany({_id:{$in:taskIds}});
      await mongoose.connection.db.collection('repaircases').deleteMany({_id:{$in:[...roots,...allChildren,...childIds]}});
      await User.deleteMany({_id:{$in:userIds}});
      console.log('Temporary F16 records removed from the isolated F16 test database.');
    }
  }catch(error){console.error('Cleanup failed:',error.message);process.exitCode=1;}
  await mongoose.disconnect();
});
