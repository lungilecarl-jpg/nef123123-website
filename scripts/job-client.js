// Production Job Centre. Keep only visible results in the DOM.
const id=s=>document.getElementById(s), tabs=[...document.querySelectorAll('[data-filter]')];
let mode='all',fund=false,pending=null;
const routes=Object.create(null), cards=[], saved=new Set();
const [dictionary,rows]=/*INSERT_LISTINGS*/[[],[]];
const template=id('job-template').content.querySelector('article');
const dateLabel=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Johannesburg'});
const value=v=>typeof v==='number'?dictionary[v]:v;
for(const row of rows){
 const [key,title,place,ref,company,closing,source,description,notes,region,level,sector,otherRegions,reviewUntil,legacyMode,labels,deadline]=row.map(value);
 const day=closing.split('T')[0]||'0';
 const category=legacyMode||(level==='Student funding'?'funding':region==='Remote'?'remote':level==='Training'?'training':'local');
 const end=reviewUntil;
 const expires=Date.parse(end);
 if(!(expires>Date.now()))continue;
 const dataset={mode:category,region,sector,level,company,end,day,otherRegions:otherRegions?.join('|')};
 cards.push({id:key,title,place,ref,closing,description,notes,dataset,labels,deadline,expires});
 routes[key]=Array.isArray(source)?source:[source];
}
try {
 for(let i=0;i<localStorage.length;i++){
  const k=localStorage.key(i);
  if(k?.startsWith('nef-job-')&&localStorage.getItem(k)==='1')saved.add(k.slice(8));
 }
}catch{}

function renderCard(record){
 if(record.node)return record.node;
 const {id:key,title,place,ref,closing,description,notes,dataset,labels}=record;
 const {mode:category,region,sector,level,company,end}=dataset;
 const otherRegions=dataset.otherRegions?.split('|')||[],source=routes[key][0];
 const isAid=level==='Student funding',hand=key.startsWith('ldoe-');
 const [day,clock]=closing.split('T');
 const c=template.cloneNode(true),q=selector=>c.querySelector(selector);
 c.id=key;c.className=category;
 if(otherRegions.length)c.dataset.otherRegions=otherRegions.join('|');
 Object.assign(c.dataset,{mode:category,region,sector,level,company,end,day:day||'0'});
 q('.tag').className='tag '+(isAid?'fund':category);
 q('.tag').textContent=category==='remote'?'REMOTE · SA':[region,...otherRegions].join(' / ').toUpperCase();
 q('.save').setAttribute('aria-label','Save '+title+' · '+place);
 q('.level').textContent=hand?'Hand delivery · '+level:level;
 q('h2').textContent=title;
 q('h2 + b').textContent=company;
 q('.place').textContent=place+(isAid?'':' · '+sector);
 q('.place + p').textContent=description;
 q('.deadline').classList.toggle('undated',!day);
 q('.deadline b').textContent=!day?'Undated · confirm availability':
  (key==='jc15-aims'&&Date.now()<Date.parse('2027-01-04T00:00:00+02:00')?'Opens 4 Jan 2027 · ':'')+
  (key==='fund2'&&Date.now()<Date.parse('2027-02-01T00:00:00Z')?'Opens 1 Feb 2027 · ':'')+
  (hand?'Hand in by ':'Closes ')+dateLabel.format(Date.parse(day))+(clock?' at '+clock+' SAST':'');
 q('details p').textContent=notes||'Check the application requirements on the official site.';
 q('small').textContent=(isAid?'PROGRAMME ':'REFERENCE ')+ref;
 q('small + p').textContent=new URL(source).hostname;
 q('.go').textContent=(source.includes('.pdf#')?'Read official notice (PDF)':isAid?'Read funding notice':'Read employer advert')+' ↗';

 c.hidden=false;
 if(labels){
  q(".deadline b").textContent=record.deadline;
  q('.go').textContent=labels[0];
  for(let i=1;i<labels.length;i++){
   const btn=q('.go').cloneNode(false);
   btn.dataset.route=String(i);btn.textContent=labels[i];q('details').append(btn);
  }
 }
 if(key.startsWith('jc12-pol')){
  q('.go').textContent='Read vacancy list (PDF) ↗';
  for(const label of ["Deadline extension (PDF)","Open application portal"]){
   const btn=q('.go').cloneNode(false);
   btn.dataset.route=String(q('details').querySelectorAll('[data-route]').length);
   btn.textContent=label+' ↗';
   q('details').appendChild(btn);
  }
 }
 const details=c.querySelector('details'),summary=details.querySelector('summary');
 summary.setAttribute('aria-label',summary.textContent+' — '+c.querySelector('h2').textContent);
 c.addEventListener('click',event=>{
  if(event.target.closest('button,a,details')||window.getSelection()?.type==='Range')return;
  details.open=!details.open;
  if(details.open)details.scrollIntoView({block:'nearest'});
 });

 const b=q('.save');
 function showSaved(){
  const on=saved.has(key);
  b.setAttribute('aria-pressed',String(on));b.textContent=on?'★ Saved':'☆ Save';
 }
 showSaved();
 b.onclick=()=>{
  if(saved.has(key))saved.delete(key);else saved.add(key);
  try{if(saved.has(key))localStorage.setItem('nef-job-'+key,'1');else localStorage.removeItem('nef-job-'+key)}catch{}
  showSaved();if(mode==='saved')draw(false);
 };
 bindRoutes(c);
 record.node=c;
 return c;
}
const closingSoon=d=>d.day!=='0'&&Date.parse(d.end)>Date.now()&&Date.parse(d.end)<=Date.now()+7*86400000;

let limit=18, matches=[];
const grid=id('grid');

let timer,soonCount=0,nextExpiry=0;
function updateDates(){
 const now=Date.now();let next=Infinity,work=0,aid=0,remote=0,removed=false;
 for(const c of cards){
  if(c.dataset.expired)continue;
  const end=c.expires;
  if(!(now<end)){
    index.get(c).expired=true;c.dataset.expired='yes';removed=true;
    if(c.node){c.node.dataset.expired='yes';c.node.remove()}saved.delete(c.id);
    try{localStorage.removeItem('nef-job-'+c.id)}catch{}
    continue;
  }
  next=Math.min(next,end);
  if(c.dataset.mode==='funding')aid++;else work++;
  if(c.dataset.mode==='remote')remote++;
 }
 id('jobTotal').textContent=work+' adverts · '+remote+' remote';
 id('fundTotal').textContent=aid+' notices';
 if(pending?.card.dataset.expired)closeDialog();
 nextExpiry=next;clearTimeout(timer);
 if(next<Infinity)timer=setTimeout(refresh,Math.max(20,Math.min(60000,next-now+5)));
 return removed;
}
function refresh(){
 const removed=updateDates();
 if(removed||mode==='soon'&&cards.filter(c=>!c.dataset.expired&&closingSoon(c.dataset)).length!==soonCount)draw(false)
}
function eligible(d,c){
 if((d.mode==="funding")!==fund)return false;return mode==='all'||(mode==='soon'&&closingSoon(d))||mode===d.mode||mode==='localjobs'&&d.mode!=='funding'||mode==='entry'&&d.level==='Entry level'||mode==='exec'&&d.level==='Executive'||mode==='saved'&&saved.has(c.id)
}

const query=id('query'),popup=id('suggestions'),index=new Map();
const aliases={jhb:'johannesburg',joburg:'johannesburg',jozi:'johannesburg',pta:'pretoria',dbn:'durban',cpt:'cape town',kzn:'kwazulu natal',gp:'gauteng',wc:'western cape',ec:'eastern cape',wfh:'remote',pe:'gqeberha',drivers:'driver',cashiers:'cashier',interns:'intern',internships:'intern',internship:'intern',learnerships:'learnership',nurses:'nurse',funds:'funding',vacancies:'jobs',vacancy:'job',grants:'grant',driving:'driver',admins:'admin',warehouses:'warehouse',scholarships:'funding'};
function words(s){
 return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')
 .replace(/\b(work(ing)?[ -]+from[ -]+home|online jobs?|online|remote work)\b/g,'remote')
 .replace(/\b(grade|gr)[ -]*12\b/g,'matric').replace(/\bcode[ -]*(\d+)/g,'code $1')
 .replace(/\bport elizabeth\b/g,'gqeberha').replace(/\bkwazulu[- ]?natal\b/g,'kwazulu natal')
 .replace(/\b(cleaning|cleaner|cleaners|housekeeping)\b/g,'clean')
 .replace(/\b(bursar(y|ies)|scholarships?|student funding|financial aid)\b/g,'funding')
 .replace(/\bcentres?\b/g,'center').replace(/[^a-z0-9]+/g,' ').trim()
 .split(' ').map(w=>Object.hasOwn(aliases,w)?aliases[w]:w).join(' ');
}
const pieces=s=>words(s).split(' ').map(w=>/^(burs|bursa|bursar|bursari|bursarie|scholar|scholars|scholarsh|scholarshi)$/.test(w)?'funding':w).filter(w=>w&&!['job','jobs','in','near','the','for','at','a','and'].includes(w));
const filterKeys=['province','field','level'];
let visible=[],choices=[],active=-1,other=[],frame=0;
// Reuse normalised text for common employers, job titles and repeated notices.
const phrases=new Map();
function normalise(s){
 if(phrases.has(s))return phrases.get(s);
 const result=words(s);
 if(phrases.size<32000)phrases.set(s,result);
 return result;
}
function buildIndex(c){
 const d=c.dataset;
 const {title,place}=c;
 const key=s=>' '+normalise(s);
 for(const w of [title,d.company,d.region,place].flatMap(v=>normalise(v).split(' ')))if(/^[a-z]{4,20}$/.test(w))lexicon.add(w);
 index.set(c,{title,place,student:d.mode==='funding',kind:d.mode,level:d.level,
 region:d.region,regions:(d.otherRegions||'').split('|'),sector:d.sector,
 name:key(title),org:key(d.company),where:key([place,d.region,d.otherRegions].join(' ')),
 tags:key([d.sector,d.level,d.mode,d.mode==='funding'?'student':'',c.ref].join(' ')),
 get body(){return this.cached??=key(c.description)+key(c.notes)}});
}
function rank(x,tokens,phrase){
 let score=0;
 for(const w of tokens){
  if(w==='funding'&&!x.student)return -1;
  if(w==='remote'&&x.kind!=='remote')return -1;
  if(['dri','driv','drive','driver'].includes(w)&&!x.name.includes(' '+w)&&!x.name.includes(' chauffeur'))return -1;
  const k=' '+w;
  const hit=s=>/^(?:\d+|it|hr)$/.test(w)?(s+' ').includes(k+' '):s.includes(k);
  if(hit(x.name))score+=x.name.startsWith(k)?90:70;
  else if(hit(x.org))score+=55;
  else if(hit(x.where))score+=42;
  else if(hit(x.tags))score+=34;
  else if(w.length>=3&&hit(x.body))score+=5;
  else return -1;
 }
 if(phrase&&x.name===' '+phrase)score+=500;
 else if(phrase&&x.name.includes(' '+phrase))score+=140;
 return score;
}
function closeList(){
 active=-1;choices=[];popup.hidden=true;
 query.setAttribute('aria-expanded','false');query.removeAttribute('aria-activedescendant');
}
function choose(n){
 const fn=choices[n];if(!fn)return;
 closeList();fn();
}
function option(label,sub,fn,group=false){
 const n=choices.push(fn)-1,row=document.createElement('div'),copy=document.createElement('span');
 row.id='pick-'+n;row.setAttribute('role','option');row.setAttribute('aria-selected','false');
 if(group)row.className='group';
 copy.textContent=label;
 if(sub){const detail=document.createElement('small');detail.textContent=sub;copy.append(detail)}
 row.append(copy);row.onmousedown=e=>e.preventDefault();row.onclick=()=>choose(n);popup.append(row);
}
function reveal(){
 closeList();query.blur();
 id('count').focus({preventScroll:true});
 id('count').scrollIntoView({block:'start'});
}
function changeSection(){
 const term=query.value;
 switchView(!fund);query.value=term;draw();
 history.replaceState(null,'',fund?'#funding':'#jobs');
 reveal();
}
function openResult(c){
 if(Date.now()>=nextExpiry)refresh();if(c.dataset.expired||!matches.includes(c))return;
 if(!visible.includes(c))draw(false,c);
 c=c.node;
 const el=c.querySelector('details');el.open=true;
 query.blur();c.tabIndex=-1;c.focus({preventScroll:true});c.scrollIntoView({block:'start'});
}
function suggestions(){
 closeList();if(document.activeElement!==query)return;
 popup.replaceChildren();
 const raw=query.value.trim();
 if(!raw){
  const examples=fund?['Honours','Engineering','Teaching','Master’s']:['Driver','Cashier','Cleaner','Work from home','Matric'];
  for(const term of examples){
   const tokens=pieces(term);
   if(matches.some(c=>rank(index.get(c),tokens,tokens.join(' '))>=0))
    option(term,'',()=>{query.value=term;draw();reveal()},true);
  }
 }else{
  const showOther=()=>option((fund?'Search jobs':'Search bursaries & funding')+' ('+other.length+')','',changeSection,true);
  if(other.length&&!matches.length){
   showOther();
   for(const c of other.slice(0,3)){
    const x=index.get(c);
    option(x.title,(x.student?'Funding':'Job')+' · '+c.dataset.company+' · '+x.place,()=>{changeSection();openResult(c)});
   }
  }
  for(const c of matches.slice(0,4)){
   const x=index.get(c);
   option(x.title,c.dataset.company+' · '+x.place,()=>openResult(c));
  }
  if(matches.length)option('Show all '+matches.length+(matches.length===1?' result':' results'),'',reveal,true);
  if(other.length&&matches.length)showOther();
  else if(!matches.length&&!other.length){
   const corrected=correction(raw);
   if(corrected)option('Search for “'+corrected+'”','Spelling suggestion',()=>{query.value=corrected;draw();reveal()},true);
   else if(/forklift|reach truck/i.test(raw)&&canFind('Logistics'))option('Try logistics','No exact match for this equipment',()=>{query.value='Logistics';draw();reveal()},true);
   else {
   const msg=document.createElement('div');msg.className='hint';msg.setAttribute('role','option');msg.setAttribute('aria-disabled','true');
   msg.textContent='No matches. Try a shorter title or a different town.';popup.append(msg);
   }
  }
 }
 if(popup.childElementCount){popup.hidden=false;popup.scrollTop=0;query.setAttribute('aria-expanded','true')}
}

function canFind(term){
 const tokens=pieces(term);
 return tokens.length&&cards.some(c=>{
  const x=index.get(c);
  return !x.expired&&x.student===fund&&rank(x,tokens,tokens.join(' '))>=0;
 });
}
function nearWord(a,b){
 if(Math.abs(a.length-b.length)>1)return false;
 if(a.length>b.length)return nearWord(b,a);
 let i=0;while(i<a.length&&a[i]===b[i])i++;
 if(a.length!==b.length)return a.slice(i)===b.slice(i+1);
 return a.slice(i+1)===b.slice(i+1)||a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2);
}
const lexicon=new Set('driver drivers cashier cleaner warehouse assistant security manager teacher matric internship receptionist learnership logistics accounting bursary funding scholarship retail'.split(' '));
function correction(raw){
 if(mode!=='all'||filterKeys.some(k=>id(k).value)||raw.length>55)return '';
 const parts=raw.toLowerCase().trim().split(/\s+/);
 for(let i=0;i<parts.length;i++){
  if(!/^[a-z]{4,20}$/.test(parts[i]))continue;
  for(const word of lexicon){
   if(word===parts[i]||!nearWord(parts[i],word))continue;
   const copy=parts.slice();copy[i]=word;
   if(canFind(copy.join(' ')))return copy.join(' ');
  }
 }
 return '';
}


for(const c of cards)buildIndex(c);
// Prepare description searches between interactions, in short idle slices.
if(typeof requestIdleCallback==='function'){
 let position=0;
 requestIdleCallback(function warm(deadline){
  const stop=performance.now()+5;
  while(position<cards.length && deadline.timeRemaining()>1 && performance.now()<stop){
   const item=index.get(cards[position++]);
   if(!item.expired)void item.body;
  }
  if(position<cards.length)requestIdleCallback(warm);
 });
}
function draw(reset=true,pin=null){
 if(frame){cancelAnimationFrame(frame);frame=0}
 if(Date.now()>=nextExpiry)updateDates();
 if(reset===true)limit=18;
 const raw=query.value.trim(),tokens=pieces(raw),phrase=tokens.join(' '),scores=new Map();
 const [region,sector,level]=filterKeys.map(k=>id(k).value);
 const filters=[region,sector,level].filter(Boolean);
 if(mode!=='all')filters.unshift(tabs.find(t=>t.dataset.filter===mode).textContent);
 id('filterNote').hidden=!filters.length;
 id('filterNote').querySelector('span').textContent=filters.join(' · ');
 id('filtersToggle').classList.toggle('active',!!(region||sector||level));
 id('clearQuery').hidden=!query.value;
 matches=[];other=[];soonCount=0;
 for(const c of cards){
  const x=index.get(c);if(x.expired)continue;
  if(mode==='soon'&&closingSoon(c.dataset))soonCount++;
  if(x.student!==fund){
   if(tokens.length){const s=rank(x,tokens,phrase);if(s>=0){scores.set(c,s);other.push(c)}}
   continue;
  }
  if(region&&region!==x.region&&!x.regions.includes(region)||sector&&sector!==x.sector||level&&level!==x.level)continue;
  if(mode!=='all'&&!eligible(c.dataset,c))continue;
  const score=rank(x,tokens,phrase);
  if(score>=0){matches.push(c);scores.set(c,score)}
 }
 id('order').options[0].textContent=raw?'Best match':'Featured first';
 if(other.length)other.sort((a,b)=>scores.get(b)-scores.get(a));
 if(tokens.length)matches.sort((a,b)=>scores.get(b)-scores.get(a));
 id('otherSection').hidden=!other.length;
 id('otherSection').textContent=(fund?'Search jobs':'Search bursaries & funding')+' ('+other.length+')';
 id('empty').textContent=filters.length?'No matches with these filters. Clear filters or try a different search.':'No matches here. Try a shorter job title, subject or town.';
 let order=id('order').value;
 const dateKey=c=>c.dataset.day==='0'?'9999':c.dataset.day;
 if(order==='date'||(mode==='soon'&&!order))matches.sort((a,b)=>dateKey(a).localeCompare(dateKey(b))||Date.parse(a.dataset.end)-Date.parse(b.dataset.end));
 if(order==='company')matches.sort((a,b)=>a.dataset.company.localeCompare(b.dataset.company));
 if(pin&&matches.includes(pin)){matches.splice(matches.indexOf(pin),1);matches.unshift(pin)}
 const showing=matches.slice(0,limit);
 if(showing.length!==visible.length||showing.some((c,n)=>visible[n]!==c)){
  const keep=new Set(showing);
  for(const c of visible)if(!keep.has(c)){c.node.hidden=true;c.node=null}
  const batch=document.createDocumentFragment();
  for(const c of showing)batch.append(renderCard(c));
  grid.replaceChildren(batch);visible=showing;
 }
 const n=matches.length;
 id('count').textContent=(n>limit?'Showing '+limit+' of ':'')+n+(n===1?' result':' results');
 id('empty').hidden=n>0;id('more').hidden=n<=limit;
 id('more').textContent='Show '+Math.min(18,Math.max(0,n-limit))+' more';
 for(let t of tabs)t.setAttribute('aria-pressed',String(t.dataset.filter===mode))
}
id('more').onclick=()=>{let start=limit;limit+=18;draw(false);matches[start]?.node?.querySelector('button').focus()};


const dialog=id('leaving');
function closeDialog(){pending=null;if(dialog.open)dialog.close()}
function destination(card,index){
 if(!card||!card.isConnected||card.hidden||card.dataset.expired||!(Date.now()<Date.parse(card.dataset.end))||!Object.hasOwn(routes,card.id)||!['0','1','2'].includes(index))return null;
 const raw=routes[card.id][index];if(!raw)return null;
 try{const u=new URL(raw);return u.protocol==='https:'&&!u.username&&!u.password&& !u.port?u:null}catch{return null}
}
function bindRoutes(c){for(const btn of c.querySelectorAll('[data-route]')){
 const index=btn.dataset.route;
 btn.onclick=()=>{
  const u=destination(c,index);if(!u){refresh();return}
  pending={card:c,index,href:u.href};
  id('provider').textContent=c.dataset.company+' • '+c.querySelector('h2').textContent;
  id('host').textContent=u.hostname;
  dialog.showModal();
 }
}
}
dialog.oncancel=()=>pending=null;
id('cancel').onclick=closeDialog;
id('proceed').onclick=()=>{
 const p=pending,u=p&&destination(p.card,p.index);closeDialog();
 if(u&&u.href===p.href&&u.hostname===id('host').textContent)window.open(u.href,'_blank','noopener,noreferrer');
 refresh()
};

function clearFilters(){
 mode='all';for(const k of filterKeys)id(k).value='';
}
function toggleFilters(show){
 id('options').hidden=!show;id('filtersToggle').setAttribute('aria-expanded',String(show));
}
id('filtersToggle').onclick=()=>{closeList();toggleFilters(id('options').hidden)};
id('removeFilters').onclick=()=>{clearFilters();draw()};
id('otherSection').onclick=changeSection;
for(const t of tabs)t.onclick=()=>{
 mode=t.dataset.filter;
 if(mode==='all')clearFilters();
 if(['entry','training','exec'].includes(mode))id('level').value='';
 draw();
};
for(const k of [...filterKeys,'order'])id(k).onchange=()=>{
 if(k==='level'&&['exec','entry','training'].includes(mode))mode='all';
 draw();
};
query.onfocus=()=>{
 if(Date.now()>=nextExpiry)refresh();
 if(window.innerWidth<651)query.scrollIntoView({block:'start'});
 suggestions();
};
query.onclick=()=>{if(popup.hidden)suggestions()};
query.oninput=()=>{
 if(frame)cancelAnimationFrame(frame);
 frame=requestAnimationFrame(()=>{frame=0;draw();suggestions()});
};
query.onkeydown=e=>{
 if(e.isComposing)return;
 if(e.key==='Escape'&&!popup.hidden){e.preventDefault();closeList();return}
 if(frame){draw();suggestions()}
 if(e.key==='Enter'&&active>=0){e.preventDefault();choose(active);return}
 if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
 if(popup.hidden)suggestions();
 if(!choices.length)return;
 e.preventDefault();
 active=active<0?(e.key==='ArrowDown'?0:choices.length-1):(active+(e.key==='ArrowDown'?1:-1)+choices.length)%choices.length;
 [...popup.children].forEach((row,n)=>row.setAttribute('aria-selected',String(n===active)));
 const row=popup.children[active];query.setAttribute('aria-activedescendant',row.id);row.scrollIntoView({block:'nearest'});
};
let picking=false;
popup.addEventListener('pointerdown',()=>{picking=true});
document.addEventListener('pointerup',()=>{picking=false});
document.addEventListener('pointercancel',()=>{picking=false});
query.onblur=()=>{if(!picking)closeList()};
document.addEventListener('pointerdown',e=>{if(!popup.contains(e.target)&&e.target!==query)closeList()});
query.addEventListener('keydown',e=>{if(e.key==='Tab')closeList()});
id('clearQuery').onclick=()=>{query.value='';draw();query.focus();closeList()};
id('jobSearch').onsubmit=e=>{
 e.preventDefault();closeList();draw();
 if(!matches.length&&other.length&&mode==='all'&&!filterKeys.some(k=>id(k).value))changeSection();
 else reveal();
};
id('reset').onclick=()=>{closeList();clearFilters();query.value='';id('order').value='';toggleFilters(false);draw()};
function switchView(student){
 closeDialog();fund=student;
 id('jobsView').setAttribute('aria-pressed',String(!fund));id('fundView').setAttribute('aria-pressed',String(fund));
 id('stats').textContent=fund?'Find support by subject, institution or location':'Find jobs by title, employer or location';
 id('warning').textContent=fund?'Never pay anyone to release funding.':'Never pay for a job.';
 query.placeholder=fund?'Subject or university':'Job, company or town';
 id('query').setAttribute('aria-label',fund?'Search student funding':'Search jobs');
 id('jobSearch').className=fund?'filters student':'filters';
 for(let k of ['field','level','jobReport','undated'])id(k).hidden=fund;
 for(let k of ['support','fundReport'])id(k).hidden=!fund;
 for(let t of tabs){
  t.hidden=fund&&!['saved','all'].includes(t.dataset.filter);
  if(t.dataset.filter==='all')t.textContent=fund?'All funding':'All jobs';
  if(t.dataset.filter==='saved')t.textContent=fund?'Saved funding':'Saved jobs';
 }
 const regions=[...new Set(cards.filter(c=>!c.dataset.expired&&(c.dataset.mode==='funding')===fund).flatMap(c=>[c.dataset.region,...(c.dataset.otherRegions?.split('|')||[])]))].sort();
 id('province').replaceChildren(new Option('All locations',''),...regions.map(r=>new Option(r,r)));
 id('reset').click()
}
function focusJob(){
 const hash=location.hash.slice(1),c=cards.find(item=>item.id===hash);
 if(c&&cards.includes(c)&&!c.dataset.expired){switchView(c.dataset.mode==='funding');openResult(c)}
 else {switchView(hash==='funding');if(hash==='closing-soon'){mode='soon';draw()}}
}
function navigate(hash){if(location.hash===hash)focusJob();else location.hash=hash}
id('jobsView').onclick=()=>navigate('#jobs');id('fundView').onclick=()=>navigate('#funding');
const sectors=[...new Set([...index.values()].filter(x=>!x.student).map(x=>x.sector).filter(Boolean))].sort();
id('field').replaceChildren(new Option('All sectors',''),...sectors.map(s=>new Option(s,s)));
window.addEventListener('pageshow',refresh);
window.addEventListener('focus',refresh);
window.addEventListener('hashchange',focusJob);updateDates();focusJob();
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
