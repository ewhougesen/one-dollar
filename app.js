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
    try{await navigator.share({title:'The $1 Experiment',text:'Can 100,000 strangers help one person go to college?',url})}
    catch(e){if(e.name!=='AbortError')byId('native').hidden=true}
  }
}
