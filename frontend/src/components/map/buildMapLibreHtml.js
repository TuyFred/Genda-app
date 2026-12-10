import {
  GENDA_PAINT_OVERRIDES,
  GENDA_RASTER_STYLE,
  GENDA_RASTER_STYLE_OSM,
  GENDA_STYLE_URL,
  KIGALI_MAP,
  MAP_BRAND,
  MAPLIBRE_CDN,
} from '../../constants/mapLibre';

function regionToZoom(region) {
  if (!region) return KIGALI_MAP.zoom;
  const latDelta = Number(region.latitudeDelta) || 0.08;
  return Math.max(7, Math.min(19, Math.round(Math.log2(360 / latDelta))));
}

/**
 * Self-contained MapLibre HTML for React Native WebView.
 * Same GendaMap bridge as before: setView, fit, syncMarkers, syncPolys, setUser, resize.
 */
export function buildMapLibreHtml(initialRegion) {
  const lat = Number(initialRegion?.latitude ?? KIGALI_MAP.latitude);
  const lng = Number(initialRegion?.longitude ?? KIGALI_MAP.longitude);
  const zoom = regionToZoom(initialRegion);
  const styleUrl = GENDA_STYLE_URL;
  const rasterStyle = GENDA_RASTER_STYLE;
  const rasterFallback = GENDA_RASTER_STYLE_OSM;
  const overrides = GENDA_PAINT_OVERRIDES;
  const badge = MAP_BRAND.badge;

  return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"/>
<link rel="stylesheet" href="${MAPLIBRE_CDN.css}"/>
<style>
html,body{margin:0;padding:0;height:100%;width:100%;overflow:hidden;background:#F4F8FD}
#map{position:fixed;inset:0;width:100%;height:100%;background:#F4F8FD}
.maplibregl-ctrl-attrib{display:none!important}
.gm-err-container,.gm-err-message,[class*="gm-err"],[data-genda-hide="1"]{display:none!important;height:0!important;opacity:0!important}
#osm-badge{position:fixed;left:8px;bottom:8px;z-index:5;background:rgba(255,255,255,.92);color:#1A3A6B;font:700 10px/1.2 system-ui,sans-serif;padding:4px 8px;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,.16)}
.genda-pin{width:28px;height:28px;border-radius:14px;color:#fff;font:800 11px/28px system-ui,sans-serif;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.28);border:2px solid #fff}
.genda-moto{width:40px;height:40px;border-radius:20px;background:#16A34A;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 12px rgba(0,0,0,.32);border:2.5px solid #fff}
.genda-moto.pulse{animation:genda-pulse 1.8s ease-out infinite}
@keyframes genda-pulse{0%{box-shadow:0 0 0 0 rgba(34,197,94,.55)}70%{box-shadow:0 0 0 16px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)}}
.genda-person-wrap{display:flex;flex-direction:column;align-items:center;transform:translateY(-4px)}
.genda-person{width:36px;height:36px;border-radius:18px;background:#3B7DD8;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,.3);border:2.5px solid #fff}
.genda-person-label{margin-top:3px;max-width:90px;padding:2px 6px;border-radius:6px;background:rgba(255,255,255,.95);color:#1A3A6B;font:700 10px/1.2 system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.16);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.user-dot{width:18px;height:18px;border-radius:9px;background:#3B7DD8;border:3px solid #fff;box-shadow:0 0 0 6px rgba(59,125,216,.28)}
.genda-poi-wrap{display:flex;flex-direction:column;align-items:center;transform:translateY(-6px)}
.genda-poi-label{margin-top:3px;max-width:110px;padding:2px 6px;border-radius:6px;background:rgba(255,255,255,.94);color:#1A3A6B;font:700 10px/1.2 system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.18);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}
</style>
</head><body>
<div id="map"></div>
<div id="osm-badge">${badge}</div>
<script src="${MAPLIBRE_CDN.js}"></script>
<script>
(function(){
  function post(type,payload){
    try{
      if(window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({type:type},payload||{})));
    }catch(e){}
  }
  function scrub(){
    try{
      document.querySelectorAll('script[src*="maps.googleapis"],script[src*="maps.gstatic"],iframe[src*="google.com/maps"],.gm-err-container,.gm-style').forEach(function(n){try{n.remove();}catch(e){}});
      var nodes=document.querySelectorAll('div,span,p,a,label');
      for(var i=0;i<nodes.length;i++){
        var el=nodes[i];
        if(el.id==='osm-badge'||el.id==='map') continue;
        if(el.closest&&(el.closest('.maplibregl-marker')||el.closest('.genda-moto')||el.closest('.genda-pin'))) continue;
        var t=String(el.textContent||'');
        if(/api\\s*key|google\\s*maps|for\\s+development\\s+purposes\\s+only|get\\s+an\\s+api\\s+key|do\\s+you\\s+own\\s+this\\s+website/i.test(t)&&t.length<420){
          el.setAttribute('data-genda-hide','1');
          el.style.cssText='display:none!important;height:0!important;opacity:0!important';
          el.textContent='';
        }
      }
    }catch(e){}
  }
  scrub();
  [500,1500,3000,6000].forEach(function(ms){ setTimeout(scrub,ms); });
  if(window.MutationObserver){
    try{
      new MutationObserver(scrub).observe(document.documentElement,{childList:true,subtree:true,characterData:true});
    }catch(e){}
  }

  if(typeof maplibregl==='undefined'){
    document.body.innerHTML='<div style="padding:24px;font:600 14px system-ui;color:#1A3A6B">MapLibre failed to load. Check network.</div>';
    post('error',{message:'maplibre missing'});
    return;
  }

  var styleUrl=${JSON.stringify(styleUrl)};
  var rasterStyle=${JSON.stringify(rasterStyle)};
  var rasterFallback=${JSON.stringify(rasterFallback)};
  var overrides=${JSON.stringify(overrides)};
  // Raster OSM only — never CARTO (watermarks API KEY REQUIRED)
  var map=new maplibregl.Map({
    container:'map',
    style:rasterStyle,
    center:[${lng},${lat}],
    zoom:${zoom},
    attributionControl:false,
    hash:false,
    maxPitch:0,
    pitchWithRotate:false
  });
  map.addControl(new maplibregl.NavigationControl({showCompass:false}),'top-right');

  var markers={};
  var userMarker=null;
  var ready=false;

  function disarmTerrain(){
    try{ if(typeof map.setTerrain==='function') map.setTerrain(null); }catch(e){}
  }

  function applyGendaBlue(){
    /* raster basemap — no vector paint overrides */
  }

  function ensureRouteLayer(){
    try{
      if(!map||typeof map.getSource!=='function') return false;
      if(typeof map.isStyleLoaded==='function'&&!map.isStyleLoaded()) return false;
      if(map.getSource('genda-routes')) return true;
      map.addSource('genda-routes',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
      map.addLayer({
        id:'genda-routes-outline',
        type:'line',
        source:'genda-routes',
        paint:{
          'line-color':'#1A3A6B',
          'line-width':8,
          'line-opacity':0.3
        },
        layout:{'line-cap':'round','line-join':'round'}
      });
      map.addLayer({
        id:'genda-routes-line',
        type:'line',
        source:'genda-routes',
        paint:{
          'line-color':['coalesce',['get','color'],'#3B7DD8'],
          'line-width':['coalesce',['get','width'],5],
          'line-opacity':0.95
        },
        layout:{'line-cap':'round','line-join':'round'}
      });
      return true;
    }catch(e){ return false; }
  }

  var MOTO_SVG='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#fff" d="M5 17a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zm14 0a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM7.2 17.5h3.1l1.2-3.2h2.3l1.6 3.2H18l-1.4-4.2c-.2-.5-.7-.8-1.2-.8h-3.1l-.6-1.5H15V9.5H9.4c-.5 0-.9.3-1.1.7L6.8 13H5.2c-.7 0-1.2.6-1.1 1.3l.2 1.4c.1.5.5.8 1 .8h1.9z"/></svg>';
  var PERSON_SVG='<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#fff" d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm0 2c-3.3 0-10 1.7-10 5v2h20v-2c0-3.3-6.7-5-10-5z"/></svg>';

  function animateMarkerTo(marker,lng,lat,ms){
    if(!marker||typeof marker.getLngLat!=='function') return;
    ms=ms||900;
    var start=marker.getLngLat();
    if(!start){ marker.setLngLat([lng,lat]); return; }
    var fromLng=start.lng, fromLat=start.lat;
    if(Math.abs(fromLng-lng)<1e-7&&Math.abs(fromLat-lat)<1e-7) return;
    if(marker.__gendaAnim) cancelAnimationFrame(marker.__gendaAnim);
    var t0=(typeof performance!=='undefined'?performance.now():Date.now());
    function step(now){
      var t=(typeof performance!=='undefined'?now:Date.now());
      var p=Math.min(1,(t-t0)/ms);
      var ease=p<0.5?2*p*p:1-Math.pow(-2*p+2,2)/2;
      try{ marker.setLngLat([fromLng+(lng-fromLng)*ease,fromLat+(lat-fromLat)*ease]); }catch(e){ return; }
      if(p<1) marker.__gendaAnim=requestAnimationFrame(step);
      else marker.__gendaAnim=null;
    }
    marker.__gendaAnim=requestAnimationFrame(step);
  }

  function pinEl(color,label,kind,title){
    var poiKinds={hospital:1,pharmacy:1,market:1,church:1,mosque:1,school:1,fuel:1,bank:1,police:1,airport:1,hotel:1,bus:1,restaurant:1};
    if(kind==='rider'){
      var moto=document.createElement('div');
      moto.className='genda-moto';
      if(color) moto.style.background=color;
      var busy=String(color||'').toLowerCase()==='#d97706';
      if(!busy) moto.classList.add('pulse');
      moto.innerHTML=MOTO_SVG;
      moto.title=title||'Moto';
      return moto;
    }
    if(kind==='passenger'||kind==='person'){
      var pwrap=document.createElement('div');
      pwrap.className='genda-person-wrap';
      var person=document.createElement('div');
      person.className='genda-person';
      if(color) person.style.background=color;
      person.innerHTML=PERSON_SVG;
      person.title=title||'Person';
      pwrap.appendChild(person);
      var plabel=document.createElement('div');
      plabel.className='genda-person-label';
      plabel.textContent=String(label||title||'P').slice(0,12);
      pwrap.appendChild(plabel);
      return pwrap;
    }
    if(kind==='user'){
      var u=document.createElement('div');
      u.className='user-dot';
      u.title='My GPS';
      return u;
    }
    if(poiKinds[kind]||title){
      var wrap=document.createElement('div');
      wrap.className='genda-poi-wrap';
      var pin=document.createElement('div');
      pin.className='genda-pin';
      pin.style.background=color||'#3B7DD8';
      pin.textContent=(label||'•').toString().slice(0,3);
      wrap.appendChild(pin);
      if(title){
        var nm=document.createElement('div');
        nm.className='genda-poi-label';
        nm.textContent=String(title).slice(0,28);
        wrap.appendChild(nm);
      }
      return wrap;
    }
    var d=document.createElement('div');
    d.className='genda-pin';
    d.style.background=color||'#3B7DD8';
    d.textContent=(label||'•').toString().slice(0,2);
    return d;
  }

  map.on('load',function(){
    disarmTerrain();
    ready=true;
    applyGendaBlue();
    ensureRouteLayer();
    post('ready',{});
    [80,250,600,1200].forEach(function(ms){ setTimeout(function(){ try{ map.resize(); }catch(e){} }, ms); });
  });

  map.on('error',function(e){
    var msg=(e&&e.error&&(e.error.message||e.error.url))||'';
    if(/carto|api.?key|Failed to fetch|AJAXError|style/i.test(String(msg))||!ready){
      try{ map.setStyle(rasterFallback); }catch(err){}
    }
  });

  map.on('style.load',function(){
    disarmTerrain();
    applyGendaBlue();
    ensureRouteLayer();
    if(!ready){
      ready=true;
      post('ready',{});
    }
  });

  map.on('click',function(e){
    if(!e||!e.lngLat) return;
    post('press',{latitude:e.lngLat.lat,longitude:e.lngLat.lng});
  });

  window.GendaMap={
    resize:function(w,h){
      var el=document.getElementById('map');
      if(el&&w>0&&h>0){ el.style.width=Math.round(w)+'px'; el.style.height=Math.round(h)+'px'; }
      try{ map.resize(); }catch(e){}
    },
    setView:function(lat,lng,z,animate){
      var la=Number(lat), ln=Number(lng);
      if(!isFinite(la)||!isFinite(ln)) return;
      map.easeTo({center:[ln,la],zoom:z||map.getZoom(),duration:animate?500:0});
    },
    fit:function(points){
      if(!points||!points.length) return;
      var b=new maplibregl.LngLatBounds();
      var n=0;
      points.forEach(function(p){
        if(!p) return;
        var la=Number(p.latitude), ln=Number(p.longitude);
        if(!isFinite(la)||!isFinite(ln)) return;
        b.extend([ln,la]);
        n+=1;
      });
      if(!n) return;
      map.fitBounds(b,{padding:48,animate:true,maxZoom:17});
    },
    syncMarkers:function(list){
      var seen={};
      (list||[]).forEach(function(m){
        if(!m||!m.id||m.latitude==null||m.longitude==null) return;
        seen[m.id]=1;
        var ll=[Number(m.longitude),Number(m.latitude)];
        if(!isFinite(ll[0])||!isFinite(ll[1])) return;
        var live=m.kind==='rider'||m.kind==='passenger'||m.kind==='person'||m.kind==='user';
        if(markers[m.id]){
          if(live) animateMarkerTo(markers[m.id],ll[0],ll[1],850);
          else markers[m.id].setLngLat(ll);
        }else{
          var useBottom=!!(m.title||m.kind==='passenger'||m.kind==='person'||{hospital:1,pharmacy:1,market:1,church:1,mosque:1,school:1,fuel:1,bank:1,police:1,airport:1,hotel:1,bus:1,restaurant:1}[m.kind]);
          var marker=new maplibregl.Marker({element:pinEl(m.color,m.label,m.kind,m.title),anchor:useBottom?'bottom':'center'})
            .setLngLat(ll)
            .addTo(map);
          marker.__gendaLive=live;
          marker.getElement().addEventListener('click',function(ev){
            ev.stopPropagation();
            post('markerPress',{id:m.id,latitude:m.latitude,longitude:m.longitude});
          });
          if(m.title) marker.setPopup(new maplibregl.Popup({offset:18}).setText(String(m.title)));
          markers[m.id]=marker;
        }
      });
      Object.keys(markers).forEach(function(id){
        if(!seen[id]){
          if(markers[id].__gendaAnim) cancelAnimationFrame(markers[id].__gendaAnim);
          markers[id].remove();
          delete markers[id];
        }
      });
    },
    syncPolys:function(list){
      if(!ensureRouteLayer()) return;
      try{
        var features=(list||[]).filter(function(p){return p&&p.coords&&p.coords.length>1}).map(function(p){
          var coords=p.coords.map(function(c){
            return [Number(c.longitude),Number(c.latitude)];
          }).filter(function(ll){
            return isFinite(ll[0])&&isFinite(ll[1])&&Math.abs(ll[1])<=90&&Math.abs(ll[0])<=180;
          });
          if(coords.length<2) return null;
          return {
            type:'Feature',
            properties:{
              id:p.id,
              color:p.color||'#3B7DD8',
              width:Number(p.width)||6,
              dashed:!!p.dashed
            },
            geometry:{ type:'LineString', coordinates:coords }
          };
        }).filter(Boolean);
        var src=map.getSource('genda-routes');
        if(src) src.setData({type:'FeatureCollection',features:features});
      }catch(e){}
    },
    setUser:function(lat,lng,show){
      if(!show){
        if(userMarker){
          if(userMarker.__gendaAnim) cancelAnimationFrame(userMarker.__gendaAnim);
          userMarker.remove();
          userMarker=null;
        }
        return;
      }
      var la=Number(lat), ln=Number(lng);
      if(!isFinite(la)||!isFinite(ln)) return;
      if(userMarker) animateMarkerTo(userMarker,ln,la,700);
      else {
        userMarker=new maplibregl.Marker({element:pinEl(null,null,'user'),anchor:'center'}).setLngLat([ln,la]).addTo(map);
        userMarker.__gendaLive=true;
      }
    }
  };
})();
</script>
</body></html>`;
}

export { regionToZoom };
