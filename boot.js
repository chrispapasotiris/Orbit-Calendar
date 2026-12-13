/* Stable bootstrap + recovery shell.
     The app itself lives in immutable /releases/<version>/ directories.
     Active version + last-known-good history are stored locally, so a broken
     future release can never strand the user: this shell offers cached rollback. */
  (function () {
    var DEFAULT_VERSION = '1.6.1';
    var KEY = 'orbit.release.v1';
    function valid(v){ return /^\d+\.\d+\.\d+$/.test(v || ''); }
    function readState(){ try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch(e){ return {}; } }
    function writeState(s){ try { localStorage.setItem(KEY, JSON.stringify(s)); } catch(e){} }
    var state = readState();
    var version = valid(state.active) ? state.active : DEFAULT_VERSION;
    var previous = valid(state.previous) ? state.previous : null;
    var history = Array.isArray(state.history) ? state.history.filter(valid) : [];

    /* Installing a new native package (APK/deb/exe) IS the user's consent to run
       the release bundled inside it. Without this, the stored "active" version
       from the old install kept booting the OLD release forever, because every
       native bundle ships all historical releases and userData survives upgrades.
       Web/PWA is deliberately excluded: there, switching releases must stay
       behind the explicit in-app update consent. */
    var isNative = !!(window.Capacitor || location.protocol === 'file:');
    var bundledChanged = state.bundledDefault !== DEFAULT_VERSION;
    if (isNative && bundledChanged && version !== DEFAULT_VERSION) {
      if (valid(version) && history.indexOf(version) === -1) history.unshift(version);
      previous = valid(version) ? version : previous;
      version = DEFAULT_VERSION;
    }
    writeState({ active: version, previous: previous, history: history.slice(0,8), bootedAt: state.bootedAt || null, bundledDefault: DEFAULT_VERSION, lastGood: state.lastGood || null });
    window.OrbitRelease = {
      version: version, previous: previous, history: history, defaultVersion: DEFAULT_VERSION,
      getState: readState,
      markGood: function(){ var s=readState(); s.bootedAt=new Date().toISOString(); s.lastGood=version; writeState(s); },
      activate: function(next){ if(!valid(next)) return; var s=readState(); var h=(s.history||[]).filter(function(v){return v!==next && v!==s.active;}); if(s.active) h.unshift(s.active); var ns={active:next,previous:s.active||null,history:h.slice(0,8),lastGood:s.lastGood||null,bootedAt:null,bundledDefault:DEFAULT_VERSION}; writeState(ns); postKeep(ns); location.reload(); },
      rollback: function(){ var s=readState(); var target=s.previous || (s.history||[])[0] || DEFAULT_VERSION; this.activate(target); }
    };
    function postKeep(s){ try { if(!('serviceWorker' in navigator)) return; var versions=[s.active, s.previous].concat(s.history||[]).concat([DEFAULT_VERSION]).filter(function(v){return valid(v);}); navigator.serviceWorker.ready.then(function(reg){ var w=reg.active||navigator.serviceWorker.controller; if(w) w.postMessage({type:'orbit-keep-versions', versions:versions}); }).catch(function(){}); } catch(e){} }
    postKeep(readState());
    function showRecovery(message){
      var boot=document.getElementById('boot');
      boot.innerHTML='<div><div class="orb">◎</div><strong>Το Orbit χρειάζεται ανάκτηση</strong><p class="muted">'+message+'</p><button class="btn" id="recover">Επιστροφή στην προηγούμενη έκδοση</button><button class="btn" id="retry">Δοκίμασε ξανά</button><p class="muted">Τα γεγονότά σου μένουν αποθηκευμένα στη συσκευή.</p></div>';
      document.getElementById('recover').onclick=function(){ window.OrbitRelease.rollback(); };
      document.getElementById('retry').onclick=function(){ location.reload(); };
    }
    var watchdog=setTimeout(function(){ showRecovery('Η έκδοση '+version+' δεν ξεκίνησε εγκαίρως.'); }, 12000);
    window.addEventListener('orbit:ready', function(){ clearTimeout(watchdog); document.getElementById('boot').remove(); window.OrbitRelease.markGood(); }, {once:true});
    window.addEventListener('orbit:fatal', function(e){ clearTimeout(watchdog); showRecovery(e.detail || 'Σφάλμα εκκίνησης.'); });
    var css=document.createElement('link'); css.rel='stylesheet'; css.href='./releases/'+version+'/styles.css'; document.head.appendChild(css);
    var script=document.createElement('script'); script.type='module'; script.src='./releases/'+version+'/app.js';
    script.onerror=function(){ clearTimeout(watchdog); showRecovery('Δεν βρέθηκαν τα αρχεία της έκδοσης '+version+'.'); };
    document.body.appendChild(script);
    if ('serviceWorker' in navigator && location.protocol !== 'file:') {
      window.addEventListener('load', function(){ navigator.serviceWorker.register('./sw.js').catch(function(){}); });
    }
  })();
