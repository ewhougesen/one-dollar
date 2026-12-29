'use strict'
const byId=id=>document.getElementById(id)
const wallets={
  btc:['Bitcoin','bc1qxtakc88se9mec76j9qe3myckm55hr2gelyqgkm'],
  eth:['Ethereum mainnet','0xd3C65bD82ceC9fe968ECA95F5B2aCbe62586d20d'],
  sol:['Solana','AHaJUbJgsyu7xgTXoDpReNdPg5kbWW5QEGxU37665onT']
}
const url=document.querySelector('[rel=canonical]').href
byId('url').textContent=url
function select(code){
  const [name,address]=wallets[code]
  byId('network').textContent=name+(code==='eth'?'':' network')
  byId('address').textContent=address
  byId('qr').src=code+'.png'
  byId('qr').alt=name+' address QR code'
  byId('copy').textContent='Copy '+code.toUpperCase()+' address'
  document.querySelectorAll('[data-coin]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.coin===code)))
}
select('sol')
document.querySelectorAll('[data-coin]').forEach(b=>b.onclick=()=>select(b.dataset.coin))
document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{
  document.querySelector('dialog[open]')?.close()
  byId('copylink').textContent='Copy link'
  select(document.querySelector('[aria-pressed=true]').dataset.coin)
  if(b.dataset.open==='sharing'){
    const storyLink=b.hasAttribute('data-share-story')||(b.closest('dialog')&&location.hash==='#my-story')
    byId('url').textContent=storyLink?url+'#my-story':url
    byId('sharecard').href=storyLink?'my-story.png':'story.png'
    byId('sharecard').download=storyLink?'My-Story.png':'The-dollar-experiment.png'
    byId('sharecard').textContent=storyLink?'Download the letter':'Download the story graphic'
  }
  byId(b.dataset.open).showModal()
})
document.querySelectorAll('dialog').forEach(d=>{
  d.querySelector('.close').onclick=()=>d.close()
  d.onclick=e=>{
    const a=d.getBoundingClientRect()
    if(e.target===d&&(e.clientX<a.left||e.clientX>a.right||e.clientY<a.top||e.clientY>a.bottom))d.close()
  }
})
async function copy(id,button){
  const el=byId(id), value=el.textContent
  try{
    await navigator.clipboard.writeText(value)
    if(el.textContent===value)button.textContent='Copied!'
  }catch{
    window.getSelection().selectAllChildren(el)
    button.textContent='Selected · copy manually'
  }
}
byId('copy').onclick=e=>copy('address',e.currentTarget)
byId('copylink').onclick=e=>copy('url',e.currentTarget)
if(navigator.share){
  byId('native').hidden=false
  byId('native').onclick=async()=>{
    try{await navigator.share({title:'The $1 Experiment',text:'Can 100,000 strangers help one person go to college?',url:byId('url').textContent})}
    catch(e){if(e.name!=='AbortError')byId('native').hidden=true}
  }
}

// The public snapshot contains only aggregate counts, values and checkpoints.
const summaryURL='https://raw.githubusercontent.com/ewhougesen/one-dollar/totals/progress.json'
const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'})
const number=new Intl.NumberFormat('en-US')
const money=n=>n===0?'$0':n<0.005?'<$0.01':currency.format(n)
let lastCheck=0
function showTotals(snapshot){
  const codes=['btc','eth','sol']
  const rows=codes.map(c=>snapshot[c])
  if(!rows.every(r=>Number.isSafeInteger(r.count)&&r.count>=0&&Number.isFinite(+r.usd)&&+r.usd>=0&&Number.isSafeInteger(r.checked)))throw Error('Missing data')
  const oldest=Math.min(...rows.map(r=>r.checked))
  if(oldest<lastCheck)return
  lastCheck=oldest
  const raised=rows.reduce((n,r)=>n+Number(r.usd),0)
  const count=rows.reduce((n,r)=>n+r.count,0)
  const checked=new Date(oldest*1000).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
  byId('amount').textContent=money(raised)
  byId('gifts').textContent=number.format(count)+(count===1?' donation':' donations')
  byId('gifts').parentElement.setAttribute('aria-label',byId('gifts').textContent+'. View donation breakdown')
  byId('meter').value=Math.min(100000,raised)
  byId('meter').setAttribute('aria-valuetext',money(raised)+' of $100,000')
  byId('currencies').replaceChildren(...rows.map((r,i)=>{
    const row=document.createElement('tr')
    for(const text of [codes[i].toUpperCase(),number.format(r.count),money(+r.usd)]){
      const cell=document.createElement('td')
      cell.textContent=text
      row.append(cell)
    }
    return row
  }))
  byId('fresh').textContent='Checked through '+checked+' · Scheduled hourly'
  byId('delayed').textContent='Last checked '+checked
  byId('delayed').hidden=(Date.now()/1000-oldest)<3*3600
}
async function refreshTotals(){
  if(document.hidden)return
  for(const path of [summaryURL,'progress.json']){
    try{
      const response=await fetch(path,{cache:'no-cache',signal:AbortSignal.timeout(8000)})
      if(!response.ok)continue
      showTotals(await response.json())
      if(path!==summaryURL)byId('delayed').hidden=false
      return
    }catch{}
  }
  byId('delayed').hidden=false
  if(!lastCheck){
    byId('gifts').textContent='View details'
    byId('fresh').textContent=byId('delayed').textContent='Totals temporarily unavailable'
  }
}
refreshTotals()
setInterval(refreshTotals,300000)
document.addEventListener('visibilitychange',refreshTotals)
