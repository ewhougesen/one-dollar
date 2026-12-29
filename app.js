'use strict'
const byId=id=>document.getElementById(id)
const wallets={
  btc:['Bitcoin','bc1qxtakc88se9mec76j9qe3myckm55hr2gelyqgkm'],
  eth:['Ethereum mainnet','0xd3C65bD82ceC9fe968ECA95F5B2aCbe62586d20d'],
  sol:['Solana','AHaJUbJgsyu7xgTXoDpReNdPg5kbWW5QEGxU37665onT']
}
const url=document.querySelector('[rel=canonical]').href
byId('url').textContent=url
// The movie is optional. Leave native controls intact if scripts aren't available.
const film=byId('film'), play=byId('play')
film.controls=false
play.hidden=false
function startFilm(){
  play.hidden=true
  film.controls=true
  film.focus({preventScroll:true})
  film.play().catch(()=>{film.controls=true})
}
play.onclick=startFilm
film.onclick=()=>{if(!film.controls)startFilm()}
film.onplay=()=>{play.hidden=true;film.controls=true}
film.onended=()=>{
  film.controls=false
  play.hidden=false
  play.firstChild.nextSibling.textContent='Replay '
  play.setAttribute('aria-label','Replay my story, 33 seconds')
}

// 1-based positions in names.json are permanent. Append new choices at the end.
// Never echo a transaction note, address or user-supplied string onto the wall.
let catalog=[], suggestions=0, wallRows, visibleNames=36
const publicNames=byId('names')
const nickname=byId('nickname'), nameForm=byId('name-form'), give=byId('donate')
const coin=()=>document.querySelector('[data-coin][aria-pressed=true]').dataset.coin
const walletHelp={
  sol:'Use Solana Pay or a wallet that sends a public memo with a direct SOL transfer. Check that the code appears in the memo before sending.',
  btc:'Your Bitcoin wallet must support a public OP_RETURN text note. A private wallet label won’t work here.',
  eth:'Use a direct ETH transfer from a wallet with a public text data field. A private note or exchange memo won’t work here.'
}
const codeHelp={
  sol:'Scan the Solana Pay QR or paste this code into the public memo. Check the memo before you send. Copying the address alone skips your name.',
  btc:'The QR contains only the address. Include this exact code as the public OP_RETURN text in the same transfer.',
  eth:'The QR contains only the address. Include this exact code as public UTF-8 text data in the same direct ETH transfer.'
}
function renderWall(){
  if(!wallRows||!catalog.length)return
  const labels=new Set()
  for(const row of wallRows){
    if(!Array.isArray(row.publicCodes)||row.count<1)continue
    for(const n of row.publicCodes){
      if(Number.isSafeInteger(n)&&n>=1&&n<=catalog.length)labels.add(catalog[n-1])
    }
  }
  const names=[...labels].sort((a,b)=>a.localeCompare(b,'en'))
  publicNames.hidden=!names.length
  publicNames.replaceChildren(...names.slice(0,visibleNames).map(label=>{
    const item=document.createElement('li')
    item.textContent=label
    return item
  }))
  const status=byId('wall-status')
  status.hidden=names.length>0
  status.textContent=names.length?'':'No public names yet. Thank you for taking the time to read my story.'
  byId('more-names').hidden=names.length<=visibleNames
}
byId('more-names').onclick=()=>{visibleNames+=36;renderWall()}
async function getCatalog(){
  byId('choose-name').disabled=true
  try{
    const response=await fetch('names.json',{cache:'no-cache'})
    if(!response.ok)throw Error()
    const data=await response.json()
    if(!Array.isArray(data.names)||!data.names.length||data.names.some(n=>typeof n!=='string'||!/^\p{L}{1,24}$/u.test(n))||!Number.isInteger(data.suggestions)||data.suggestions<1||data.suggestions>data.names.length)throw Error()
    catalog=data.names
    suggestions=data.suggestions
    byId('available-names').replaceChildren(...[...catalog].sort((a,b)=>a.localeCompare(b,'en')).map(label=>{
      const option=document.createElement('option')
      option.value=label
      return option
    }))
    byId('choose-name').disabled=false
    renderWall()
  }catch{
    byId('name-invite').textContent='The thank-you wall is temporarily unavailable. Gifts still count without a name.'
    byId('wall-status').textContent='The name list is temporarily unavailable.'
    document.querySelector('[data-name-first]').textContent='Give with crypto'
  }
}
function showNameForm(open){
  nameForm.hidden=!open
  byId('gift-info').hidden=open
  byId('givetitle').textContent=open?'Choose a name':'Give with crypto'
  give.scrollTop=0
  if(open){
    byId('wallet-help').textContent=walletHelp[coin()]+' A public note may add a fee.'
    nickname.focus({preventScroll:true})
  }
}
function clearName(){
  nameForm.reset()
  nickname.setCustomValidity('')
  byId('named-gift').hidden=true
  byId('name-invite').hidden=false
  byId('tag').textContent=byId('chosen').textContent=''
  byId('copytag').textContent='Copy code'
  showNameForm(false)
}
byId('choose-name').onclick=()=>showNameForm(true)
byId('skip').onclick=()=>{clearName();byId('choose-name').focus()}
byId('suggest').onclick=()=>{
  let n=Math.floor(Math.random()*suggestions)
  if(catalog[n]===nickname.value)n=(n+1)%suggestions
  nickname.value=catalog[n]
  nickname.setCustomValidity('')
  byId('consent').checked=false
}
nickname.oninput=()=>{
  nickname.setCustomValidity('')
  byId('consent').checked=false
}
// Avoid showing a stale QR while a different currency image downloads.
function setQR(src,description){
  const img=byId('qr'), status=byId('qr-status')
  if(img.getAttribute('src')===src&&img.complete&&img.naturalWidth)return
  img.hidden=true
  status.hidden=false
  status.textContent='Loading QR code…'
  const ready=()=>{
    if(img.getAttribute('src')!==src||!img.complete)return
    if(img.naturalWidth){img.hidden=false;status.hidden=true}
    else status.textContent='QR unavailable. Copy the address below.'
  }
  img.onload=img.onerror=ready
  img.alt=description
  img.src=src
  ready()
}
function memoImage(uri){
  const grid=qrcode(0,'M')
  grid.addData(uri,'Byte')
  grid.make()
  const n=grid.getModuleCount(), size=6
  const img=document.createElement('canvas')
  img.width=img.height=(n+8)*size
  const ctx=img.getContext('2d')
  ctx.fillStyle='#fff'
  ctx.fillRect(0,0,img.width,img.height)
  ctx.fillStyle='#000'
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    if(grid.isDark(y,x))ctx.fillRect((x+4)*size,(y+4)*size,size,size)
  }
  return img.toDataURL('image/png')
}
nameForm.onsubmit=e=>{
  e.preventDefault()
  const id=catalog.findIndex(name=>name.toLowerCase()===nickname.value.trim().toLowerCase())+1
  if(!id){
    nickname.setCustomValidity('Choose a listed name, try a nickname or use your first initial.')
    nickname.reportValidity()
    return
  }
  if(!byId('consent').checked)return
  const code=coin(), tag='OD1-SHOW-'+String(id).padStart(5,'0')
  byId('tag').textContent=tag
  byId('chosen').textContent=catalog[id-1]
  byId('include-code').textContent=codeHelp[code]
  if(code==='sol'){
    try{
      setQR(memoImage('solana:'+wallets.sol[1]+'?memo='+tag),'Solana Pay QR with your public name code')
    }catch{
      byId('include-code').textContent='The QR contains only the address. Enter this exact code in your public memo before sending.'
    }
  }
  byId('named-gift').hidden=false
  byId('name-invite').hidden=true
  showNameForm(false)
  byId('copytag').focus({preventScroll:true})
}
byId('remove-name').onclick=()=>{select(coin());byId('choose-name').focus()}
byId('copytag').onclick=e=>copy('tag',e.currentTarget)
give.addEventListener('close',()=>{if(!give.open)select(coin())})
const catalogReady=getCatalog()

function select(code){
  clearName()
  const [name,address]=wallets[code]
  byId('network').textContent=name+(code==='eth'?'':' network')
  byId('address').textContent=address
  setQR(code+'.png',name+' address QR code')
  byId('copy').textContent='Copy '+code.toUpperCase()+' address'
  document.querySelectorAll('[data-coin]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.coin===code)))
}
select('sol')
document.querySelectorAll('a[href="#give"]').forEach(link=>link.onclick=()=>{
  link.closest('dialog')?.close()
  film.pause()
})
document.querySelectorAll('[data-coin]').forEach(b=>b.onclick=()=>{
  if(coin()===b.dataset.coin)return
  const editing=!nameForm.hidden
  select(b.dataset.coin)
  if(editing&&catalog.length)showNameForm(true)
})
document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{
  document.querySelector('dialog[open]')?.close()
  byId('copylink').textContent='Copy link'
  select(coin())
  if(b.dataset.open==='sharing'){
    const storyLink=b.hasAttribute('data-share-story')||(b.closest('dialog')&&location.hash==='#my-story')
    byId('url').textContent=storyLink?url+'#my-story':url
    byId('sharecard').href=storyLink?'my-story.png':'story.png'
    byId('sharecard').download=storyLink?'My-Story.png':'The-dollar-experiment.png'
    byId('sharecard').textContent=storyLink?'Download the letter':'Download the story graphic'
  }
  film.pause()
  byId(b.dataset.open).showModal()
  if(b.hasAttribute('data-name-first'))catalogReady.then(()=>{
    if(give.open&&catalog.length)showNameForm(true)
  })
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
    try{await navigator.share({title:'Dear Internet · My college fund',text:'Can 100,000 strangers help one person go to college?',url:byId('url').textContent})}
    catch(e){if(e.name!=='AbortError')byId('native').hidden=true}
  }
}

// The snapshot contains aggregate counts, values, checkpoints and opted-in name IDs.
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
  wallRows=rows
  renderWall()
  const raised=rows.reduce((n,r)=>n+Number(r.usd),0)
  const count=rows.reduce((n,r)=>n+r.count,0)
  const checked=new Date(oldest*1000).toLocaleString('en-US',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'})
  byId('amount').textContent=money(raised)
  byId('gifts').textContent=number.format(count)+(count===1?' wallet gift':' wallet gifts')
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
    byId('wall-status').textContent='Supporter names are temporarily unavailable.'
    byId('gifts').textContent='View details'
    byId('fresh').textContent=byId('delayed').textContent='Totals temporarily unavailable'
  }
}
refreshTotals()
setInterval(refreshTotals,300000)
document.addEventListener('visibilitychange',refreshTotals)
