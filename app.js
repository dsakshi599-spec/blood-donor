(()=>{
const C=window.CFG||{},$=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BG=['A+','A-','B+','B-','AB+','AB-','O+','O-'];
const ready=C.SUPABASE_KEY&&!/^PASTE/.test(C.SUPABASE_KEY)&&window.supabase;
const sb=ready?window.supabase.createClient(C.SUPABASE_URL,C.SUPABASE_KEY):null;
const today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*6e4).toISOString().slice(0,10);
const fmt=d=>d?new Date(d+'T00:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}):'—';
const nextEl=(l,g)=>{if(!l)return null;const d=new Date(l+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+(g==='male'?90:120));return d.toISOString().slice(0,10)};
function toast(m,bad){const t=document.createElement('div');t.className='toast'+(bad?' bad':'');t.setAttribute('role','status');t.textContent=m;document.body.append(t);setTimeout(()=>t.remove(),5000)}
const fail=e=>{let m=(e&&e.message)||'Something went wrong. Try again.';if(/Database error saving new user/i.test(m))m='Registration rejected. Mobile must be 10 digits starting 6-9; donors must be 18-65; last donation cannot be in the future; email must be unused.';toast(m,true)};
const badge=s=>`<span class="badge ${{approved:'ok',verified:'ok',pending:'warn',fulfilled:'ok'}[s]||'bad'}">${esc(s)}</span>`;
async function chrome(){
 let u=null;if(sb){const{data}=await sb.auth.getSession();u=data.session?data.session.user:null}
 $('#nav').innerHTML=`<header class="nav"><div class="wrap bar"><a class="logo" href="index.html">Blood Donor Finder</a><nav aria-label="Main"><a href="index.html#find">Find donors</a><a href="index.html#requests">Open requests</a><a href="request.html">Post request</a>${u?'<a href="dashboard.html">Dashboard</a><button id="out" class="link">Log out</button>':'<a href="join.html#login">Log in</a><a class="btn sm" href="join.html#register">Become a donor</a>'}</nav></div></header>`;
 $('#foot').innerHTML='<footer class="foot">This site helps you find and contact donors. It does not supply, test, store or transfuse blood, and it cannot confirm medical fitness. Confirm availability and compatibility with a licensed blood bank or hospital. Phone numbers are shown only to logged-in users, only for consenting donors, and every reveal is logged.</footer>';
 if(!sb)$('#main').insertAdjacentHTML('afterbegin','<div class="banner" role="alert">Setup incomplete: paste your Supabase publishable key into config.js.</div>');
 const o=$('#out');if(o)o.addEventListener('click',async()=>{await sb.auth.signOut();location.href='index.html'});
 $$('[data-bg]').forEach(s=>s.innerHTML='<option value="">Select</option>'+BG.map(g=>`<option>${g}</option>`).join(''));
 return u}
function home(){
 let sel='';const T=$('#tiles');
 T.innerHTML=BG.map(g=>`<button type="button" class="tile" role="radio" aria-checked="false" data-g="${g}">${g}</button>`).join('');
 T.addEventListener('click',e=>{const t=e.target.closest('.tile');if(!t)return;sel=t.dataset.g;$$('.tile').forEach(x=>x.setAttribute('aria-checked',String(x===t)))});
 $('#sform').addEventListener('submit',async e=>{e.preventDefault();if(!sel)return toast('Pick a blood group first.',true);
  const f=new FormData(e.target);const{data,error}=await sb.rpc('bd_search_donors',{p_group:sel,p_district:f.get('district')||'',p_area:f.get('area')||''});if(error)return fail(error);
  $('#results').innerHTML=data.length?`<h2>${data.length} donor${data.length>1?'s':''} for ${esc(sel)}</h2><div class="grid">`+data.map(d=>`<article class="card"><span class="bg">${esc(d.blood_group)}</span><h3>${esc(d.display_name)}</h3><p>${esc(d.area)}, ${esc(d.district)}</p><p class="mute">Last donated: ${fmt(d.last_donation_date)}</p><span class="badge ok">Available</span><button class="btn sm" data-reveal="donor" data-id="${esc(d.user_id)}">Show phone</button></article>`).join('')+'</div>':`<p class="empty">No approved, available ${esc(sel)} donors match. Clear the area filter, then call the hospital blood bank. Don't wait on this page.</p>`;
  $('#results').scrollIntoView({behavior:'smooth'})});
 sb.rpc('bd_active_requests').then(({data,error})=>{if(error)return fail(error);
  $('#reqs').innerHTML=data.length?data.map(r=>`<article class="card"><span class="bg">${esc(r.blood_group)}</span><h3>${esc(r.units)} unit${r.units>1?'s':''} at ${esc(r.hospital)}</h3><p>${esc(r.district)} · needed by ${fmt(r.required_date)}</p>${r.urgency==='urgent'?'<span class="badge bad">Urgent</span>':'<span class="badge">Planned</span>'}${r.note?`<p class="mute">${esc(r.note)}</p>`:''}<button class="btn sm ghost" data-reveal="request" data-id="${esc(r.id)}">I can help: show phone</button></article>`).join(''):'<p class="empty">No verified open requests right now.</p>'});
 sb.rpc('bd_public_stats').then(({data})=>{if(data)$('#stats').innerHTML=`<div><b>${+data.donors}</b>approved donors</div><div><b>${+data.open}</b>open requests</div><div><b>${+data.fulfilled}</b>requests fulfilled</div>`})}
document.addEventListener('click',async e=>{const b=e.target.closest('[data-reveal]');if(!b||!sb)return;
 const{data:{session}}=await sb.auth.getSession();if(!session){location.href='join.html#login';return}
 b.disabled=true;const{data,error}=await sb.rpc(b.dataset.reveal==='donor'?'bd_reveal_donor_contact':'bd_reveal_request_contact',{p_id:b.dataset.id});
 if(error){b.disabled=false;return fail(error)}
 const a=document.createElement('a');a.className='btn sm';a.href='tel:'+String(data).replace(/\D/g,'');a.textContent='Call '+data;b.replaceWith(a)});
function join(){
 const show=()=>{const r=location.hash==='#register';$('#login').hidden=r;$('#reg').hidden=!r};addEventListener('hashchange',show);show();
 $('#ld').max=today();
 const df=$('#donorf');$$('[name=role]').forEach(r=>r.addEventListener('change',()=>{df.disabled=$('[name=role]:checked').value!=='donor'}));
 $('#login').addEventListener('submit',async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));const{error}=await sb.auth.signInWithPassword({email:f.email,password:f.password});if(error)return fail(error);location.href='dashboard.html'});
 $('#reg').addEventListener('submit',async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target)),donor=f.role==='donor',btn=e.submitter;
  const meta={app:'bdf',full_name:f.full_name.trim(),phone:f.phone,role:f.role};
  if(donor)Object.assign(meta,{blood_group:f.blood_group,gender:f.gender,dob:f.dob,district:f.district.trim(),area:f.area.trim(),last_donation_date:f.last_donation_date||'',contact_consent:f.contact_consent==='on'});
  btn.disabled=true;const{data,error}=await sb.auth.signUp({email:f.email,password:f.password,options:{data:meta}});btn.disabled=false;
  if(error)return fail(error);
  if(data.session){location.href='dashboard.html'}else toast('Account created. Confirm the email we sent, then log in.')})}
async function request(u){
 if(!u){location.href='join.html#login';return}
 $('#rd').min=today();
 $('#rform').addEventListener('submit',async e=>{e.preventDefault();const f=Object.fromEntries(new FormData(e.target));e.submitter.disabled=true;
  const{error}=await sb.from('bd_requests').insert({requester:u.id,patient_name:f.patient_name.trim(),blood_group:f.blood_group,units:+f.units,hospital:f.hospital.trim(),district:f.district.trim(),required_date:f.required_date,contact_phone:f.contact_phone,urgency:f.urgency,note:f.note.trim()||null});
  if(error){e.submitter.disabled=false;return fail(error)}toast('Request submitted. It goes live after admin verification.');setTimeout(()=>location.href='dashboard.html',1500)})}
async function dash(u){
 if(!u){location.href='join.html#login';return}
 const{data:p}=await sb.from('bd_profiles').select('*').eq('id',u.id).maybeSingle();
 if(!p){$('#dash').innerHTML='<p class="empty">No profile found. Register through this site so your profile is created.</p>';return}
 $('#dash').innerHTML=`<h1>Hello, ${esc(p.full_name.split(' ')[0])}</h1><section id="sd"></section><section id="sr"></section><section id="sa"></section>`;
 if(p.role==='donor')donorSec(u);reqSec(u);if(p.role==='admin')adminSec()}
async function donorSec(u){
 const{data:d}=await sb.from('bd_donors').select('*').eq('user_id',u.id).maybeSingle();if(!d)return;
 const draw=()=>{const ne=nextEl(d.last_donation_date,d.gender);
 $('#sd').innerHTML=`<h2>Donor profile</h2><form id="df" class="panel form"><p>${badge(d.status)} <b>${esc(d.blood_group)}</b></p><p class="mute">${d.status==='pending'?'Waiting for an admin to call and approve you. You are not searchable yet.':d.status==='approved'?'You are searchable when available and eligible.':'Your profile is not visible.'}</p>
 <label>District<input name="district" value="${esc(d.district)}" required maxlength="40"></label><label>Area<input name="area" value="${esc(d.area)}" required maxlength="40"></label>
 <label>Last blood donation<input type="date" name="last_donation_date" value="${esc(d.last_donation_date||'')}" max="${today()}"></label>
 <p class="mute">${ne?`Indicative next date: ${fmt(ne)}${ne>today()?' (hidden from search until then)':''}. The blood bank's doctor decides real eligibility.`:'No donation recorded.'}</p>
 <label class="inl"><input type="checkbox" name="available" ${d.available?'checked':''}> I am available to donate now</label>
 <label class="inl"><input type="checkbox" name="contact_consent" ${d.contact_consent?'checked':''}> Logged-in users may see my phone number</label>
 <button class="btn" type="submit">Save changes</button></form>`;
 $('#df').addEventListener('submit',async e=>{e.preventDefault();const f=new FormData(e.target);
  const v={district:f.get('district').trim(),area:f.get('area').trim(),last_donation_date:f.get('last_donation_date')||null,available:f.has('available'),contact_consent:f.has('contact_consent')};
  const{error}=await sb.from('bd_donors').update(v).eq('user_id',u.id);if(error)return fail(error);Object.assign(d,v);toast('Saved.');draw()})};draw()}
async function reqSec(u){
 const{data,error}=await sb.from('bd_requests').select('*').eq('requester',u.id).order('created_at',{ascending:false});if(error)return fail(error);
 $('#sr').innerHTML='<h2>My blood requests</h2>'+(data.length?'<div class="grid">'+data.map(r=>`<article class="card"><span class="bg">${esc(r.blood_group)}</span><p>${esc(r.units)} unit(s), ${esc(r.hospital)}</p><p class="mute">Needed by ${fmt(r.required_date)}</p>${badge(r.status)}${['pending','verified'].includes(r.status)?`<div class="acts"><button class="btn sm" data-st="fulfilled" data-id="${esc(r.id)}">Mark fulfilled</button><button class="btn sm ghost" data-st="cancelled" data-id="${esc(r.id)}">Cancel</button></div>`:''}</article>`).join('')+'</div>':'<p class="empty">No requests yet. <a href="request.html">Post one</a>.</p>');
 $$('[data-st]',$('#sr')).forEach(b=>b.addEventListener('click',async()=>{const{error}=await sb.from('bd_requests').update({status:b.dataset.st}).eq('id',b.dataset.id);if(error)return fail(error);reqSec(u)}))}
async function adminSec(){
 const[d,r]=await Promise.all([sb.from('bd_donors').select('user_id,blood_group,gender,dob,district,area,bd_profiles(full_name,phone)').eq('status','pending'),sb.from('bd_requests').select('id,blood_group,units,hospital,district,required_date,contact_phone,patient_name,bd_profiles(full_name)').eq('status','pending')]);
 if(d.error||r.error)return fail(d.error||r.error);
 const act=(k,id,ok,no)=>`<div class="acts"><button class="btn sm" data-act="${k}:${ok}" data-id="${esc(id)}">Approve</button><button class="btn sm ghost" data-act="${k}:${no}" data-id="${esc(id)}">Reject</button></div>`;
 $('#sa').innerHTML=`<h2>Admin: donors waiting (${d.data.length})</h2><p class="mute">Call the number before approving. That call is the verification.</p><div class="grid">${d.data.map(x=>`<article class="card"><span class="bg">${esc(x.blood_group)}</span><h3>${esc(x.bd_profiles.full_name)}</h3><p>${esc(x.bd_profiles.phone)}</p><p class="mute">${esc(x.area)}, ${esc(x.district)} · born ${fmt(x.dob)}</p>${act('donor',x.user_id,'approved','rejected')}</article>`).join('')||'<p class="empty">Nothing waiting.</p>'}</div>
 <h2>Admin: requests waiting (${r.data.length})</h2><div class="grid">${r.data.map(x=>`<article class="card"><span class="bg">${esc(x.blood_group)}</span><h3>${esc(x.units)} unit(s) for ${esc(x.patient_name)}</h3><p>${esc(x.hospital)}, ${esc(x.district)}</p><p class="mute">Requester ${esc(x.bd_profiles.full_name)}, ${esc(x.contact_phone)}</p>${act('request',x.id,'verified','rejected')}</article>`).join('')||'<p class="empty">Nothing waiting.</p>'}</div>`;
 $$('[data-act]',$('#sa')).forEach(b=>b.addEventListener('click',async()=>{const[k,s]=b.dataset.act.split(':');b.disabled=true;
  const{error}=await sb.rpc(k==='donor'?'bd_admin_set_donor':'bd_admin_set_request',k==='donor'?{p_id:b.dataset.id,p_status:s}:{p_id:b.dataset.id,p_status:s});
  if(error){b.disabled=false;return fail(error)}adminSec()}))}
(async()=>{const u=await chrome();if(!sb)return;const p=document.body.dataset.page;({home,join,request:()=>request(u),dashboard:()=>dash(u)})[p]();
})();
})();
