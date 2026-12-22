const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { developmentUri } = require('./f16DevDatabase');
const User = require('../src/models/User');
const Task = require('../src/models/TransportTask');
const Cases = require('../src/modules/intake/RepairCase');
const oid = key => new mongoose.Types.ObjectId(createHash('sha256').update(key).digest('hex').slice(0,24));
async function main() {
  await mongoose.connect(developmentUri());
  if (mongoose.connection.name !== 'repairloop_yeana_dev') throw new Error('Wrong development database; stopped.');
  const customer = await User.findOne({email:'loan.customer@example.test',role:'Customer',isActive:true,isEmailVerified:true}).lean();
  const manager = await User.findOne({email:'loan.admin@example.test',role:{$in:['Manager','Admin']},isActive:true}).lean();
  if (!customer || !manager) throw new Error('The existing verified loan Customer and active loan Admin/Manager accounts are required.');
  let tech = await User.findOne({email:'warranty.technician@example.test'});
  let password;
  if (tech && (tech.fullName !== 'F16 Demo Technician' || tech.role !== 'Technician' || !tech.isActive || tech.authProvider !== 'local')) throw new Error('The existing technician email belongs to a different/inactive account; it was not changed.');
  if (!tech || process.argv.includes('--reset-technician-password')) {
    password = `Tech!1${randomBytes(18).toString('hex')}`;
    if (tech) { tech.password = await bcrypt.hash(password,12); await tech.save(); }
    else tech = await User.create({fullName:'F16 Demo Technician',email:'warranty.technician@example.test',phone:'01000000002',role:'Technician',password:await bcrypt.hash(password,12),authProvider:'local',isActive:true,isEmailVerified:true,acceptedTerms:true});
  }
  await Promise.all([Cases.init(),Task.init()]);
  const suffix = process.argv.includes('--new-example') ? randomUUID().slice(0,8) : String(customer._id).slice(-8);
  const now = Date.now(), day = 86400000;
  await mongoose.connection.transaction(async session => {
    for (const kind of ['CURRENT','EXPIRED','LEGACY','UNREPAIRED']) {
      const key = `F16-DEMO-${kind}-${suffix}`;
      const caseId = oid(key), taskId = oid(`${key}-return`);
      if (await mongoose.connection.db.collection('repaircases').findOne({_id:caseId},{session})) continue;
      const deliveredAt = new Date(now-(kind==='EXPIRED'?40:2)*day), repairedAt=new Date(deliveredAt.getTime()-day);
      const repaired=kind!=='UNREPAIRED', duration=kind==='LEGACY'?undefined:30;
      const quote={version:1,items:[{description:'Charging port workmanship',type:'Part',quantity:1,unitPrice:0},{description:'Repair labour',type:'Labour',quantity:1,unitPrice:0}],total:0,scope:'Labelled F16 demo: inspect and correct charging-port workmanship.',warrantyTerms:'30 days from return delivery for the original charging-port workmanship only; new physical damage is excluded.',...(duration===undefined?{}:{warrantyDurationDays:duration}),createdAt:new Date(repairedAt.getTime()-day),validUntil:new Date(now+7*day),status:repaired?'Accepted':'Rejected',issuedBy:manager._id,respondedAt:new Date(repairedAt.getTime()-3600000),respondedBy:customer._id,decisionSource:'Customer portal'};
      const record={_id:caseId,caseNumber:key,customerUser:customer._id,customer:{name:customer.fullName,email:customer.email,phone:customer.phone},device:{category:'Mobile phone',brand:'F16 Demo',model:`${kind.toLowerCase()} warranty phone`,serialNumber:key,accessories:['Charger'],reportedFaults:'Labelled development sample: intermittent charging'},intake:{method:'Walk-in',receivedAt:new Date(repairedAt.getTime()-2*day),physicalCondition:'Labelled development example'},diagnosis:{findings:'Labelled development sample; not a real assessment'},status:repaired?'Ready for return':'Quotation rejected',quotations:[quote],...(repaired?{execution:{outcome:'Repaired',progress:100,tasks:[{id:'labelled-demo-work',title:'Labelled sample port correction',status:'Done'}],checks:['Power-on and charging','Core functionality','Final visual inspection'].map(name=>({name,result:'Pass',notes:'Labelled development fixture only'})),workRevision:1,checksWorkRevision:1,checksQuotationVersion:1,closedAt:repairedAt,readyForReturnAt:repairedAt}}:{}),transport:{returnTask:taskId,returnDeliveredAt:deliveredAt,deliveredOutcome:repaired?'Repaired':'QuotationRejected',quotationVersion:1,warrantyTerms:repaired?quote.warrantyTerms:'',...(duration===undefined?{}:{warrantyDurationDays:repaired?duration:null}),repairScope:quote.scope},f16Demo:true,createdAt:new Date(repairedAt.getTime()-3*day),updatedAt:deliveredAt,__v:0};
      await mongoose.connection.db.collection('repaircases').insertOne(record,{session});
      await new Task({_id:taskId,customer:customer._id,type:'RepairReturn',sourceFamily:'Repair',sourceId:caseId,sourceLabel:key,deviceLabel:`F16 Demo ${kind.toLowerCase()} warranty phone`,contact:{name:customer.fullName,phone:customer.phone},location:{latitude:23.8103,longitude:90.4125,address:'F16 labelled demonstration address, Dhaka',confirmed:true},status:'Completed',active:true,completedAt:deliveredAt,completedBy:manager._id,history:[{action:'Completed',actor:manager._id,at:deliveredAt,notes:'F16 labelled development fixture; no real delivery.'}]}).save({session});
    }
  });
  console.log('F16 labelled development examples are ready. Existing examples were preserved.');
  console.log('Examples: CURRENT (covered review), EXPIRED (new quotation), LEGACY (duration verification), UNREPAIRED (blocked).');
  console.log('Original quotations are zero-cost samples. No payment or invoice was invented.');
  console.log('Customer:',customer.email);console.log('Manager/Admin:',manager.email);
  console.log('Technician:',tech.email);
  if(password)console.log('Technician password (save privately):',password);
  else console.log('Existing technician password was preserved.');
  console.log('Open http://localhost:5173/repair-warranty through shared login.');
}
main().catch(error=>{console.error('F16 demo seed failed:',error.message);process.exitCode=1;}).finally(()=>mongoose.disconnect());
