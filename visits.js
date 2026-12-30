// Only fixed event and video labels leave the page. Never send a URL, query
// string, personal identifier, wallet, amount, or payment result.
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
  const films = new Map([
    ['story',   ['ohCkGZ3Ez7M', 0]],
    // Keep old tagged links working while the video is private.
    ['seats',   ['HResv7PzzyM', Infinity]],
    ['dot',     ['fpfgqsN04Oo', 0]],
    ['letters', ['jIcbCyhuFSE', Date.parse('2027-01-01T18:00:00Z')]]
  ])
  const picker = document.querySelector('#short-choice')
  const thanks = document.querySelector('#short-thanks')
  function sourceOfVisit() {
    const tag = new URLSearchParams(location.search).get('short')
    if (films.has(tag)) return ['tag',tag]
    if (document.referrer) try {
      const url = new URL(document.referrer)
      const host = url.hostname
      let id
      if (host === 'youtu.be') id = url.pathname.match(/^\/([\w-]{11})\/?$/)?.[1]
      if (['www.youtube.com','youtube.com','m.youtube.com'].includes(host)) {
        id = url.pathname === '/watch' ? url.searchParams.get('v') :
          url.pathname.match(/^\/shorts\/([\w-]{11})\/?$/)?.[1]
      }
      for (const [name,[known]] of films) if (known === id) return ['ref',name]
    } catch {}
    return ['','']
  }
  function updateChoice(now) {
    if (!picker) return
    picker.hidden = !!(current.film || current.dismissed)
    if (picker.hidden) return
    let active = 0
    for (const button of picker.querySelectorAll('button[data-film]')) {
      const name = button.dataset.film
      if (!films.has(name)) continue
      button.hidden = now < films.get(name)[1]
      if (!button.hidden) active++
    }
    picker.toggleAttribute('data-single',active === 1)
  }
  // Reload per-tab state after history navigation, including a cached page.
  function restore() {
    try {
      const state = JSON.parse(sessionStorage.getItem(key))
      if (state && (!current || state.time >= current.time)) current = state
    } catch {}
  }
  restore()
  function send(name) {
    try {
      fetch(sink + name, {
        method:'POST', mode:'cors', keepalive:true, credentials:'omit',
        redirect:'error', referrerPolicy:'no-referrer', cache:'no-store'
      }).catch(() => {})
    } catch {}
  }
  function record(event,answer) {
    if (document.prerendering || (document.hidden && !event)) return
    const now = Date.now()
    const day = calendar.format(new Date(now))
    if (!current || current.day !== day || !Number.isFinite(current.time) ||
        current.time > now || now-current.time >= inactive) {
      const [signal,film] = sourceOfVisit()
      current = { day, time:now, donate:false, options:false, card:false, film }
      if (thanks) thanks.textContent = ''
      send(film ? 'visit/'+signal+'/'+film : 'visit')
    }
    if (answer && !current.film && !current.dismissed) {
      if (films.has(answer) && now >= films.get(answer)[1]) {
        current.film = answer
        const earlier = (current.donate ? 1 : 0) + (current.card ? 2 : 0)
        send('answer/'+answer+'/'+earlier)
        if (thanks) thanks.textContent = 'Thanks for letting me know!'
      } else if (answer === 'other') {
        current.dismissed = true
        if (thanks) thanks.textContent = 'Thanks for stopping by!'
      }
    }
    updateChoice(now)
    const card = event === 'card' || event === 'custom'
    if ((inView || card) && !current.options) {
      current.options = true
      send('options')
    }
    if (card || event === 'donate') {
      const field = card ? 'card' : 'donate'
      const suffix = films.has(current.film) ? '/' + current.film : ''
      send(current[field] ? 'again-' + event : event + suffix)
      current[field] = true
    }
    lastActive = current.time = now
    try { sessionStorage.setItem(key,JSON.stringify(current)) } catch {}
  }
  function activate(e) {
    if (e.isTrusted === false || e.defaultPrevented ||
        (e.type === 'auxclick' ? e.button !== 1 : e.button !== 0)) return
    const answer = e.type === 'click' && e.target?.closest?.('#short-choice button[data-film]')
    if (answer && !answer.hidden) return record(null,answer.dataset.film)
    const a = e.target?.closest?.('a[data-count]')
    if (a) record(a.dataset.count)
  }
  function seen() { if (!document.hidden) record() }
  function activity() { if (Date.now()-lastActive > 60000) seen() }
  document.addEventListener('click',activate)
  document.addEventListener('auxclick',activate)
  document.addEventListener('visibilitychange',seen)
  document.addEventListener('prerenderingchange',seen)
  window.addEventListener('pageshow',()=>{restore();seen()})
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
