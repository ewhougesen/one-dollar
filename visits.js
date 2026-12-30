// The visitor report only receives event labels. No IDs, page contents, amounts,
// query strings, referral data, wallet data or payment results are sent.
;(() => {
  'use strict'
  const source = 'https://ewhougesen.github.io'
  const sink = 'https://dear-internet-visits.klhdk.chatgpt.site/count/'
  const inactive = 30 * 60 * 1000
  const key = 'one-dollar:visit:1'
  if (location.origin !== source || !/^\/one-dollar\/(?:index\.html)?$/.test(location.pathname) ||
      new URLSearchParams(location.search).get('preview') === '1' ||
      navigator.globalPrivacyControl === true || navigator.doNotTrack === '1' ||
      navigator.webdriver || window.top !== window || typeof fetch !== 'function') return
  const calendar = new Intl.DateTimeFormat('sv-SE', {
    timeZone:'Europe/Copenhagen', year:'numeric', month:'2-digit', day:'2-digit'
  })
  let current = null
  let inView = false
  let lastActive = 0
  // Only booleans and local timing data are kept in this tab. The memory
  // fallback lets the site work when a browser blocks session storage.
  try { current = JSON.parse(sessionStorage.getItem(key)) } catch {}
  function send(name) {
    try {
      fetch(sink + name, {
        method:'POST', mode:'cors', keepalive:true, credentials:'omit',
        redirect:'error', referrerPolicy:'no-referrer', cache:'no-store'
      }).catch(() => {})
    } catch {}
  }
  function record(event) {
    if (document.prerendering || (document.hidden && !event)) return
    const now = Date.now()
    const day = calendar.format(new Date(now))
    if (!current || current.day !== day || !Number.isFinite(current.time) ||
        current.time > now || now-current.time >= inactive) {
      current = { day, time:now, donate:false, options:false, card:false }
      send('visit')
    }
    const card = event === 'card' || event === 'custom'
    if ((inView || card) && !current.options) {
      current.options = true
      send('options')
    }
    if (card || event === 'donate') {
      const field = card ? 'card' : 'donate'
      send(current[field] ? 'again-' + event : event)
      current[field] = true
    }
    lastActive = current.time = now
    try { sessionStorage.setItem(key,JSON.stringify(current)) } catch {}
  }
  function activate(e) {
    if (e.isTrusted === false || e.defaultPrevented ||
        (e.type === 'auxclick' ? e.button !== 1 : e.button !== 0)) return
    const a = e.target?.closest?.('a[data-count]')
    if (a) record(a.dataset.count)
  }
  function seen() { if (!document.hidden) record() }
  function activity() { if (Date.now()-lastActive > 60000) seen() }
  document.addEventListener('click',activate)
  document.addEventListener('auxclick',activate)
  document.addEventListener('visibilitychange',seen)
  document.addEventListener('prerenderingchange',seen)
  window.addEventListener('pageshow',seen)
  for(const name of ['scroll','keydown','pointerdown'])
    window.addEventListener(name,activity,{passive:true})
  const options = document.querySelector('#give .ways')
  seen()
  if (options && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries=>{
      const entry = entries[entries.length-1]
      inView = entry.isIntersecting && entry.intersectionRatio >= .15
      if (inView) seen()
    },{threshold:.15})
    observer.observe(options)
  }
})()
