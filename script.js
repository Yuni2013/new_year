import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js";
import SunCalc from "https://cdn.jsdelivr.net/npm/suncalc@1.9.0/+esm";

(() => {
  "use strict";
  const LAT = 37.6895, LON = 129.0333;
  const KST = 9 * 60 * 60 * 1000;
  const NEW_YEAR = Date.UTC(2027,0,1,0,0,0) - KST;
  const FIREWORKS_START = NEW_YEAR - 10*60*1000;
  const FIREWORKS_END = NEW_YEAR + 15*60*1000;
  const $ = id => document.getElementById(id);
  const sceneEl = $("scene"), root = $("threeRoot"), fxCanvas = $("skyCanvas");
  const fx = fxCanvas.getContext("2d");
  let width=innerWidth, height=innerHeight, dpr=Math.min(devicePixelRatio||1,2);
  let selectedTime = new Date(), particles=[], rockets=[], lastLaunch=0, lastClockSecond=-1;
  let timePlaying=true, timeSpeed=1, previousFrame=performance.now(), lastSkyUpdate=0, lastConstellationUpdate=0;
  let dragging=false, pointerX=0, pointerY=0, yaw=0, pitch=0, targetYaw=0, targetPitch=0, fov=68;
  const camera = new THREE.PerspectiveCamera(fov,width/height,.1,1800);
  camera.position.set(0,10,0);
  pitch=targetPitch=-0.045;
  const renderer = new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:"high-performance"});
  renderer.setPixelRatio(dpr); renderer.setSize(width,height); renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.12;
  root.appendChild(renderer.domElement);
  const world = new THREE.Scene();
  const skyGeo = new THREE.SphereGeometry(850,48,32);
  const skyMat = new THREE.ShaderMaterial({side:THREE.BackSide, uniforms:{top:{value:new THREE.Color("#07152c")},mid:{value:new THREE.Color("#173653")},low:{value:new THREE.Color("#5a6175")},sunGlow:{value:0}}, vertexShader:`varying vec3 vPos; void main(){vPos=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`, fragmentShader:`varying vec3 vPos; uniform vec3 top; uniform vec3 mid; uniform vec3 low; uniform float sunGlow; void main(){float h=normalize(vPos).y; vec3 c=mix(low,mid,smoothstep(-0.12,0.35,h)); c=mix(c,top,smoothstep(0.15,0.8,h)); float glow=exp(-pow((h+0.015)*5.0,2.0))*sunGlow; c=mix(c,vec3(1.0,0.52,0.32),glow*0.62); gl_FragColor=vec4(c,1.0);}`});
  const sky = new THREE.Mesh(skyGeo,skyMat); world.add(sky);
  const oceanGeo = new THREE.PlaneGeometry(1800,1800,220,220);
  // 불규칙한 다중 방향 파도와 자연스러운 바다 반사 셰이더
  const oceanMat = new THREE.ShaderMaterial({
    uniforms:{
      uTime:{value:0},
      uWaterColor:{value:new THREE.Color("#123b52")},
      uSunDirection:{value:new THREE.Vector3(.2,.5,-1).normalize()},
      uSunStrength:{value:0}
    },
    vertexShader:`varying vec3 vWorldPosition;
      uniform float uTime;
      float waveHeight(vec2 p){
        float warp=sin(p.x*.012+uTime*.19)*7.0+cos(p.y*.016-uTime*.16)*5.0;
        vec2 q=p+vec2(warp,warp*.63);
        return sin(dot(q,vec2(.031,.012))+uTime*.72)*.72
          +sin(dot(q,vec2(-.014,.043))-uTime*.91)*.48
          +sin(dot(q,vec2(.052,-.027))+uTime*1.13)*.24
          +sin(dot(q,vec2(.008,.019))-uTime*.48)*.16;
      }
      void main(){
        vec4 baseWorld=modelMatrix*vec4(position,1.0);
        vec3 displaced=position;
        displaced.z=waveHeight(baseWorld.xz);
        vec4 worldPosition=modelMatrix*vec4(displaced,1.0);
        vWorldPosition=worldPosition.xyz;
        gl_Position=projectionMatrix*viewMatrix*worldPosition;
      }`,
    fragmentShader:`varying vec3 vWorldPosition;
      uniform float uTime;
      uniform vec3 uWaterColor;
      uniform vec3 uSunDirection;
      uniform float uSunStrength;
      float waveHeight(vec2 p){
        float warp=sin(p.x*.012+uTime*.19)*7.0+cos(p.y*.016-uTime*.16)*5.0;
        vec2 q=p+vec2(warp,warp*.63);
        return sin(dot(q,vec2(.031,.012))+uTime*.72)*.72
          +sin(dot(q,vec2(-.014,.043))-uTime*.91)*.48
          +sin(dot(q,vec2(.052,-.027))+uTime*1.13)*.24
          +sin(dot(q,vec2(.008,.019))-uTime*.48)*.16;
      }
      float hash21(vec2 p){
        p=fract(p*vec2(123.34,456.21));
        p+=dot(p,p+45.32);
        return fract(p.x*p.y);
      }
      float noise21(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.0-2.0*f);
        return mix(mix(hash21(i),hash21(i+vec2(1.0,0.0)),f.x),
          mix(hash21(i+vec2(0.0,1.0)),hash21(i+vec2(1.0,1.0)),f.x),f.y);
      }
      void main(){
        vec2 p=vWorldPosition.xz;
        float h=waveHeight(p);
        float hx=waveHeight(p+vec2(.8,0.0));
        float hz=waveHeight(p+vec2(0.0,.8));
        vec3 normal=normalize(vec3(-(hx-h)/.8,1.0,-(hz-h)/.8));
        vec3 viewDir=normalize(cameraPosition-vWorldPosition);
        vec3 lightDir=normalize(uSunDirection);
        vec3 reflected=reflect(-viewDir,normal);
        float fresnel=pow(1.0-max(dot(normal,viewDir),0.0),4.2);
        float diffuse=.58+.42*max(dot(normal,normalize(vec3(-.25,1.0,.15))),0.0);
        vec3 halfDir=normalize(lightDir+viewDir);
        float sunSpec=pow(max(dot(normal,halfDir),0.0),115.0)*uSunStrength;
        float softSpec=pow(max(dot(normal,halfDir),0.0),24.0)*uSunStrength*.22;
        float fineNoise=noise21(p*.11+vec2(uTime*.035,-uTime*.021));
        float broadNoise=noise21(p*.026+vec2(-uTime*.012,uTime*.009));
        float streak=pow(max(0.0,sin(p.x*.17+p.y*.061+fineNoise*2.2+uTime*.7)),13.0);
        float glint=streak*smoothstep(.48,.82,fineNoise)*uSunStrength;
        float shimmer=(fineNoise*.55+broadNoise*.45);
        vec3 reflectedSky=mix(vec3(.018,.055,.085),vec3(.34,.52,.61),smoothstep(.18,.88,reflected.y*.5+.5));
        reflectedSky=mix(reflectedSky,vec3(.78,.67,.53),pow(max(dot(reflected,lightDir),0.0),18.0)*uSunStrength*.55);
        vec3 deep=mix(uWaterColor,vec3(.006,.026,.047),.3);
        vec3 color=deep*(.72+diffuse*.3);
        color+=vec3(.018,.045,.061)*(shimmer-.45);
        color=mix(color,reflectedSky,fresnel*.72);
        color+=vec3(.93,.84,.68)*(sunSpec+softSpec+glint*.22);
        float distanceFade=smoothstep(1500.0,80.0,length(vWorldPosition.xz-cameraPosition.xz));
        color=mix(color,vec3(.30,.46,.54),distanceFade*.12);
        gl_FragColor=vec4(color,1.0);
      }`
  });
  const ocean = new THREE.Mesh(oceanGeo,oceanMat);
  ocean.rotation.x=-Math.PI/2;
  ocean.position.set(0,-1.8,-350);
  world.add(ocean);
  const ambient = new THREE.AmbientLight(0xffffff,.8); world.add(ambient);
  const sunLight = new THREE.DirectionalLight(0xffd4a1,1.4); world.add(sunLight);
  const sunMesh = new THREE.Mesh(new THREE.SphereGeometry(9,24,16),new THREE.MeshBasicMaterial({color:"#fff0c8"})); world.add(sunMesh);
  const moonMat = new THREE.ShaderMaterial({uniforms:{uLightDir:{value:new THREE.Vector3(1,0,0)}},
    vertexShader:`varying vec3 vWorldNormal; void main(){vWorldNormal=normalize(mat3(modelMatrix)*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
    fragmentShader:`varying vec3 vWorldNormal;uniform vec3 uLightDir;void main(){float lit=dot(normalize(vWorldNormal),normalize(uLightDir));float edge=smoothstep(-.055,.055,lit);vec3 color=mix(vec3(.035,.045,.065),vec3(.78,.83,.88),edge);color*=.78+.22*max(lit,0.0);gl_FragColor=vec4(color,1.0);}`});
  const moonMesh = new THREE.Mesh(new THREE.SphereGeometry(4.2,48,32),moonMat); world.add(moonMesh);
  function makeSkyLabel(text){
    const canvas=document.createElement("canvas");canvas.width=960;canvas.height=240;
    const ctx=canvas.getContext("2d");ctx.font="700 128px sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.fillStyle="rgba(5,13,24,.84)";ctx.strokeStyle="rgba(255,255,255,.48)";ctx.lineWidth=5;
    ctx.beginPath();ctx.roundRect(12,12,936,216,34);ctx.fill();ctx.stroke();
    ctx.fillStyle="#fff7e8";ctx.shadowColor="rgba(0,0,0,.95)";ctx.shadowBlur=20;ctx.fillText(text,480,120);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map:texture,transparent:true,depthWrite:false}));
    sprite.scale.set(78,19.5,1);world.add(sprite);return sprite;
  }
  const sunLabel=makeSkyLabel("태양 · SUN"),moonLabel=makeSkyLabel("달 · MOON"),polarisLabel=makeSkyLabel("북극성 · POLARIS");
  polarisLabel.scale.set(78,19.5,1);
  const polarisMarker=new THREE.Mesh(new THREE.SphereGeometry(1.7,12,8),new THREE.MeshBasicMaterial({color:0xffe6b0}));world.add(polarisMarker);
  const constellationGroup=new THREE.Group();world.add(constellationGroup);
  // 주요 별의 적경(RA), 적위(Dec)를 이용한 계절별 별자리 안내선.
  // 별자리 선은 대표적인 밝은 별을 연결한 관측용 도식이다.
  const constellationDefs=[
    {name:"오리온자리",stars:[[88.79,7.4],[81.28,6.35],[83.0,-0.3],[84.05,-1.2],[85.19,-1.9],[86.94,-9.7],[78.63,-8.2]],edges:[[0,1],[0,2],[1,2],[2,3],[3,4],[2,5],[4,6],[5,6]]},
    {name:"황소자리",stars:[[68.98,16.5],[56.75,24.1],[63.6,28.0],[81.57,28.6],[84.41,21.1]],edges:[[1,2],[2,3],[3,4],[4,0],[0,2]]},
    {name:"쌍둥이자리",stars:[[113.65,31.9],[116.33,28.0],[99.43,16.4],[95.74,22.5],[106.03,20.6],[110.03,21.98]],edges:[[0,2],[2,4],[4,5],[1,3],[3,4]]},
    {name:"큰개자리",stars:[[101.287,-16.7],[95.67,-17.96],[104.66,-28.97],[107.1,-26.39],[111.02,-29.3]],edges:[[1,0],[0,2],[2,3],[3,4]]},
    {name:"사자자리",stars:[[152.09,11.97],[146.46,23.77],[168.53,20.52],[177.26,14.57],[177.26,-0.82],[148.19,-8.75]],edges:[[0,1],[1,2],[2,3],[3,4],[4,5],[5,0]]},
    {name:"전갈자리",stars:[[247.35,-26.43],[240.08,-22.62],[252.54,-34.29],[263.4,-37.1],[264.33,-42.99],[241.36,-19.8]],edges:[[5,1],[1,0],[0,2],[2,3],[3,4]]},
    {name:"백조자리",stars:[[310.36,45.28],[305.56,40.26],[292.68,27.96],[296.24,45.13],[292.68,51.73]],edges:[[0,1],[1,2],[2,3],[3,0],[0,4]]},
    {name:"거문고자리",stars:[[279.23,38.78],[281.19,37.6],[282.52,33.36],[276.99,33.36]],edges:[[0,1],[1,2],[2,3],[3,0]]},
    {name:"카시오페이아자리",stars:[[10.13,56.54],[2.29,59.15],[14.18,60.72],[21.45,60.24],[28.6,63.67]],edges:[[0,1],[1,2],[2,3],[3,4]]},
    {name:"큰곰자리",stars:[[165.93,61.75],[165.46,56.38],[178.46,53.69],[183.86,57.03],[193.51,55.96],[200.98,54.93],[206.89,49.31]],edges:[[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,2]]},
    // 황도 12궁에 해당하는 나머지 별자리
    {name:"양자리",stars:[[31.79,23.46],[28.66,20.81],[28.38,19.29]],edges:[[0,1],[1,2]]},
    {name:"게자리",stars:[[134.62,11.86],[131.17,9.19],[130.82,21.47],[131.17,18.15]],edges:[[0,1],[1,3],[3,2],[2,0]]},
    {name:"처녀자리",stars:[[201.30,-11.16],[195.54,10.96],[190.42,-1.45],[184.98,-0.67],[203.67,-0.60]],edges:[[1,3],[3,2],[2,0],[0,4]]},
    {name:"천칭자리",stars:[[222.72,-16.04],[229.25,-9.38],[225.49,-11.90]],edges:[[0,2],[2,1]]},
    {name:"궁수자리",stars:[[276.04,-34.38],[283.82,-26.30],[285.65,-29.88],[275.25,-29.83],[276.99,-25.42],[271.45,-30.42]],edges:[[5,3],[3,0],[0,2],[2,1],[3,4]]},
    {name:"염소자리",stars:[[326.76,-16.13],[305.25,-14.78],[325.02,-16.66],[304.51,-12.54]],edges:[[3,1],[1,2],[2,0]]},
    {name:"물병자리",stars:[[322.89,-5.57],[331.45,-0.32],[343.66,-15.82],[335.41,-7.78]],edges:[[0,3],[3,1],[1,2]]},
    {name:"물고기자리",stars:[[22.87,15.35],[11.90,3.28],[2.10,2.76],[359.80,6.86]],edges:[[0,1],[1,2],[2,3]]}
  ];
  // 실제 주요 항성의 적경(RA), 적위(Dec), 화면상 상대 밝기(크기).
  // 별자리 정의에 포함된 별도 합쳐 같은 좌표의 별이 중복 표시되지 않게 한다.
  const brightStarCatalog=[
    [101.287,-16.716,3.2], // 시리우스
    [95.988,-52.696,2.8], // 카노푸스
    [213.915,19.182,2.8], // 아르크투루스
    [279.235,38.784,3.0], // 베가
    [79.172,45.998,2.8], // 카펠라
    [78.634,-8.202,2.8], // 리겔
    [114.825,5.225,2.5], // 프로키온
    [88.793,7.407,2.8], // 베텔게우스
    [24.429,-57.237,2.7], // 아케르나르
    [210.956,-60.373,2.8], // 하다르
    [297.696,8.868,2.7], // 알타이르
    [68.980,16.509,2.6], // 알데바란
    [247.352,-26.432,2.8], // 안타레스
    [201.298,-11.161,2.8], // 스피카
    [116.329,28.026,2.5], // 폴룩스
    [344.413,-29.622,2.7], // 포말하우트
    [310.358,45.280,2.8], // 데네브
    [152.093,11.967,2.7], // 레굴루스
    [113.650,31.888,2.4], // 카스토르
    [81.283,6.350,2.3], // 벨라트릭스
    [84.053,-1.202,2.5], // 알닐람
    [86.939,-9.670,2.4], // 알니탁
    [83.002,-0.299,2.4], // 민타카
    [182.090,-50.722,2.4], // 아크룩스
    [186.650,-63.099,2.3], // 미모사
    [191.930,-59.689,2.3], // 가크룩스
    [193.507,55.960,2.2], // 메그레즈
    [165.932,61.751,2.3], // 두베
    [200.981,54.925,2.3], // 미자르
    [14.177,60.717,2.4], // 감마 카시오페이아
    [2.295,59.150,2.3], // 카시오페이아 베타
    [281.193,37.606,2.3], // 쉘리아크
    [282.520,33.363,2.3], // 술라파트
    [322.890,-5.571,2.2], // 사달멜리크
    [331.446,-0.320,2.2], // 사달수드
    [22.870,15.345,2.1], // 하말
    [31.793,23.462,2.0], // 셰라탄
    [326.760,-16.127,2.1], // 데네브 알게디
    [275.248,-29.828,2.2], // 카우스 메디아
    [283.816,-26.296,2.2] // 눈키
  ];
  const starCatalog=[];
  const starKeys=new Set();
  for(const star of [...brightStarCatalog,...constellationDefs.flatMap(def=>def.stars.map(([ra,dec])=>[ra,dec,1.65]))]){
    const key=star[0].toFixed(3)+","+star[1].toFixed(3);
    if(!starKeys.has(key)){starKeys.add(key);starCatalog.push(star);}
  }
  const starCount=starCatalog.length;
  const starPositions=new Float32Array(starCount*3),starSizes=new Float32Array(starCount);
  const starRA=new Float32Array(starCount),starDec=new Float32Array(starCount);
  starCatalog.forEach(([ra,dec,size],i)=>{starRA[i]=ra;starDec[i]=dec;starSizes[i]=size;});
  const starGeo=new THREE.BufferGeometry();
  starGeo.setAttribute("position",new THREE.BufferAttribute(starPositions,3));
  starGeo.setAttribute("size",new THREE.BufferAttribute(starSizes,1));
  const starMat=new THREE.PointsMaterial({color:0xffffff,size:2.1,sizeAttenuation:false,transparent:true,opacity:.9});
  const starField=new THREE.Points(starGeo,starMat);world.add(starField);
  function equatorialToVector(raDeg,decDeg,date){const ra=raDeg*Math.PI/180,dec=decDeg*Math.PI/180;const lst=localSidereal(date);const ha=lst-ra;const lat=LAT*Math.PI/180;const alt=Math.asin(Math.sin(dec)*Math.sin(lat)+Math.cos(dec)*Math.cos(lat)*Math.cos(ha));const az=Math.atan2(-Math.sin(ha)*Math.cos(dec),Math.sin(dec)*Math.cos(lat)-Math.cos(dec)*Math.sin(lat)*Math.cos(ha));return new THREE.Vector3(Math.sin(az)*Math.cos(alt),Math.sin(alt),-Math.cos(az)*Math.cos(alt)).multiplyScalar(760);}
  function localSidereal(date){const jd=date.getTime()/86400000+2440587.5;let t=(jd-2451545)/36525;let gmst=280.46061837+360.98564736629*(jd-2451545)+.000387933*t*t-t*t*t/38710000;return ((gmst+LON)%360+360)%360*Math.PI/180;}
  const constellationObjects=constellationDefs.map(def=>{
    const group=new THREE.Group();
    const positions=new Float32Array(def.edges.length*6);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
    const line=new THREE.LineSegments(geometry,new THREE.LineBasicMaterial({color:0xc5e5ff,transparent:true,opacity:.95,depthTest:false}));
    const label=makeSkyLabel(def.name);
    label.scale.set(58,14.5,1);
    group.add(line,label);constellationGroup.add(group);
    return {def,group,positions,geometry,label};
  });
  function setConstellations(date){
    for(const item of constellationObjects){
      const points=item.def.stars.map(([ra,dec])=>equatorialToVector(ra,dec,date));
      let visibleCount=0;
      item.def.edges.forEach(([a,b],i)=>{
        const p=points[a],q=points[b],offset=i*6;
        item.positions[offset]=p.x;item.positions[offset+1]=p.y;item.positions[offset+2]=p.z;
        item.positions[offset+3]=q.x;item.positions[offset+4]=q.y;item.positions[offset+5]=q.z;
        if(p.y>0&&q.y>0)visibleCount++;
      });
      item.geometry.attributes.position.needsUpdate=true;
      item.geometry.computeBoundingSphere();
      const center=points.reduce((sum,p)=>sum.add(p),new THREE.Vector3()).multiplyScalar(1/points.length);
      item.label.position.copy(center).add(new THREE.Vector3(0,18,0));
      item.group.visible=center.y>0&&visibleCount>0;
    }
  }
  function resize(){width=innerWidth;height=innerHeight;dpr=Math.min(devicePixelRatio||1,2);renderer.setPixelRatio(dpr);renderer.setSize(width,height);camera.aspect=width/height;camera.updateProjectionMatrix();fxCanvas.width=width*dpr;fxCanvas.height=height*dpr;fxCanvas.style.width=width+"px";fxCanvas.style.height=height+"px";fx.setTransform(dpr,0,0,dpr,0,0);}
  function dateParts(date){return new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit"}).format(date);}
  function timeParts(date){return new Intl.DateTimeFormat("en-GB",{timeZone:"Asia/Seoul",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).format(date);}
  function clockParts(date){const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Seoul",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}).formatToParts(date);return Object.fromEntries(parts.map(p=>[p.type,p.value]));}
  function dateTimeToDate(){const d=$("dateInput").value,t=$("timeInput").value;if(!d||!t)return null;const normalizedTime=t.length===5?t+":00":t;const value=new Date(d+"T"+normalizedTime+"+09:00");return Number.isNaN(value.getTime())?null:value;}
  function updateInputs(date){const p=clockParts(date);$("dateInput").value=p.year+"-"+p.month+"-"+p.day;$("timeInput").value=p.hour+":"+p.minute+":"+p.second;}
  function sunPosition(date){const p=SunCalc.getPosition(date,LAT,LON);return {alt:p.altitude,az:p.azimuth,azDeg:(p.azimuth*180/Math.PI+180)%360};}
  function updateDirectionLabel(){const azDeg=(-yaw*180/Math.PI+360)%360;const dirs=["북쪽","동쪽","남쪽","서쪽"];const idx=Math.round(azDeg/90)%4;const label=$("directionLabel");if(label)label.textContent=dirs[idx];}
  function setSky(date){const sun=sunPosition(date), altitude=sun.alt;const daylight=THREE.MathUtils.clamp((altitude+0.12)/0.42,0,1);const twilight=THREE.MathUtils.clamp(1-Math.abs(altitude+.035)/.3,0,1);const night=1-daylight;
    const top=new THREE.Color("#07152c").lerp(new THREE.Color("#5790b5"),daylight).lerp(new THREE.Color("#b26f70"),twilight*.42);
    const mid=new THREE.Color("#173653").lerp(new THREE.Color("#9ac1d0"),daylight).lerp(new THREE.Color("#ed9b79"),twilight*.55);
    const low=new THREE.Color("#46566c").lerp(new THREE.Color("#c9d6d4"),daylight).lerp(new THREE.Color("#f2b58b"),twilight*.7);
    skyMat.uniforms.top.value.copy(top);skyMat.uniforms.mid.value.copy(mid);skyMat.uniforms.low.value.copy(low);skyMat.uniforms.sunGlow.value=twilight;
    starMat.opacity=$("showStars").checked?THREE.MathUtils.clamp(1-daylight*1.5,0,1):0;for(let i=0;i<starCount;i++){const v=equatorialToVector(starRA[i],starDec[i],date);starPositions[i*3]=v.x;starPositions[i*3+1]=v.y;starPositions[i*3+2]=v.z;}starGeo.attributes.position.needsUpdate=true;if(performance.now()-lastConstellationUpdate>1000){lastConstellationUpdate=performance.now();constion(date);}
    constellationGroup.visible=$("showConstellations").checked&&altitude<=0.02;
    const sp=SunCalc.getPosition(date,LAT,LON);const az=sp.azimuth+Math.PI;const alt=sp.altitude;
    const sunVec=new THREE.Vector3(Math.sin(az)*Math.cos(alt),Math.sin(alt),-Math.cos(az)*Math.cos(alt)).multiplyScalar(700);
    sunMesh.position.copy(sunVec);sunMesh.visible=alt>-0.12;sunLabel.position.copy(sunVec).add(new THREE.Vector3(0,20,0));sunLabel.visible=sunMesh.visible;sunLight.position.copy(sunVec);sunLight.intensity=daylight*1.6;
    const isDay=altitude>0.02;const mp=SunCalc.getMoonPosition(date,LAT,LON);const maz=mp.azimuth+Math.PI;moonMesh.position.set(Math.sin(maz)*Math.cos(mp.altitude)*680,Math.sin(mp.altitude)*680,-Math.cos(maz)*Math.cos(mp.altitude)*680);moonMesh.visible=!isDay&&mp.altitude>-0.1;moonLabel.position.copy(moonMesh.position).add(new THREE.Vector3(0,13,0));moonLabel.visible=moonMesh.visible;moonMat.uniforms.uLightDir.value.copy(sunVec).normalize();const polarisNow=equatorialToVector(37.95,89.26,date);polarisMarker.position.copy(polarisNow);polarisMarker.visible=!isDay&&polarisNow.y>0;polarisLabel.position.copy(polarisNow).add(new THREE.Vector3(0,27,0));polarisLabel.visible=polarisMarker.visible; 
    oceanMat.uniforms.uWaterColor.value.copy(new THREE.Color("#102c42").lerp(new THREE.Color("#58899a"),daylight).lerp(new THREE.Color("#b37d78"),twilight*.25));
    oceanMat.uniforms.uSunDirection.value.copy(sunVec).normalize();
    oceanMat.uniforms.uSunStrength.value=THREE.MathUtils.clamp((altitude+.12)/.5,0,1)*1.35;
    const rise=SunCalc.getTimes(date,LAT,LON).sunrise;const set=SunCalc.getTimes(date,LAT,LON).sunset;
    $("sunriseTime").textContent=Number.isNaN(rise.getTime())?"없음":timeParts(rise).slice(0,5);$("sunsetTime").textContent=Number.isNaN(set.getTime())?"없음":timeParts(set).slice(0,5);
    $("altitudeLabel").textContent=(alt*180/Math.PI).toFixed(1)+"°";$("azimuthLabel").textContent=sun.azDeg.toFixed(1)+"°";
    $("moonLabel").textContent=moonPhase(date);
    updateDirectionLabel();
    const phase=alt<-.12?"night":alt<-.01?"dawn":alt<.08?"sunrise":"day";sceneEl.dataset.phase=phase;
    if(date.getTime()>=NEW_YEAR&&date.getTime()<FIREWORKS_END){sceneEl.classList.add("event-visible");$("eyebrow").textContent="HELLO, 2027";$("headline").innerHTML="HAPPY<br><em>NEW YEAR</em>";$("subline").textContent="2027년, 새로운 시작을 축하합니다";}
    else{sceneEl.classList.remove("event-visible");}
    const kst=dateParts(date);$("clock").textContent=timeParts(date);document.title="sky";
    return sun;
  }
  function constion(date){setConstellations(date);}
  function moonPhase(date){const p=SunCalc.getMoonIllumination(date).phase;return p<0.03||p>=0.97?"삭":p<0.22?"초승달":p<0.28?"상현달":p<0.47?"차오르는 달":p<0.53?"망":p<0.72?"기우는 달":p<0.78?"하현달":"그믐달";}
  // 불꽃놀이는 화면 캔버스가 아닌 3D 월드 공간에 생성한다.
  const fireworksGroup = new THREE.Group();
  world.add(fireworksGroup);
  const fireworkColors = [0xffc857,0xff6b6b,0x8bd3ff,0xc6a0ff,0xff91c8,0xffffff];
  let lastWorldLaunch = 0;
  function worldDirection(az,alt=0){
    return new THREE.Vector3(Math.sin(az)*Math.cos(alt),Math.sin(alt),-Math.cos(az)*Math.cos(alt));
  }
  function launchWorldRocket(){
    const az = (Math.random()-.5)*1.55;
    const direction = worldDirection(az,0);
    const targetAlt = .22 + Math.random()*.35;
    const start = direction.clone().multiplyScalar(330);
    const target = worldDirection(az,targetAlt).multiplyScalar(330);
    const color = fireworkColors[Math.floor(Math.random()*fireworkColors.length)];
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1.8,8,6),new THREE.MeshBasicMaterial({color}));
    mesh.position.copy(start);
    fireworksGroup.add(mesh);
    worldRockets.push({mesh,start,target,color,progress:0,speed:.012+Math.random()*.006});
  }
  const worldRockets = [];
  const worldBursts = [];
  function createWorldBurst(position,color,amount=110){
    const positions = new Float32Array(amount*3);
    const velocities = [];
    for(let i=0;i<amount;i++){
      positions[i*3]=position.x;positions[i*3+1]=position.y;positions[i*3+2]=position.z;
      const v = new THREE.Vector3(Math.random()*2-1,Math.random()*2-1,Math.random()*2-1).normalize().multiplyScalar(1.1+Math.random()*2.5);
      velocities.push(v);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.BufferAttribute(positions,3));
    const material = new THREE.PointsMaterial({color,size:4.2,transparent:true,opacity:1,depthWrite:false,blending:THREE.AdditiveBlending});
    const points = new THREE.Points(geometry,material);
    fireworksGroup.add(points);
    worldBursts.push({points,velocities,age:0,life:105});
  }
  function updateWorldFireworks(){
    const eventTime=selectedTime===null?Date.now():selectedTime.getTime();
    const active=eventTime>=FIREWORKS_START&&eventTime<=FIREWORKS_END;
    const climax=eventTime>=NEW_YEAR-20000&&eventTime<=NEW_YEAR+20000;
    if(active&&performance.now()-lastWorldLaunch>(climax?480:1050)){
      launchWorldRocket();
      if(climax&&Math.random()>.35)launchWorldRocket();
      lastWorldLaunch=performance.now();
    }
    for(let i=worldRockets.length-1;i>=0;i--){
      const r=worldRockets[i];r.progress=Math.min(1,r.progress+r.speed);
      r.mesh.position.lerpVectors(r.start,r.target,r.progress);
      if(r.progress>=1){
        createWorldBurst(r.mesh.position,r.color,climax?155:105);
        fireworksGroup.remove(r.mesh);r.mesh.geometry.dispose();r.mesh.material.dispose();worldRockets.splice(i,1);
      }
    }
    for(let i=worldBursts.length-1;i>=0;i--){
      const b=worldBursts[i];b.age++;
      const attr=b.points.geometry.attributes.position;
      for(let j=0;j<b.velocities.length;j++){
        const v=b.velocities[j];v.y-=.018;
        attr.array[j*3]+=v.x;attr.array[j*3+1]+=v.y;attr.array[j*3+2]+=v.z;
        v.multiplyScalar(.985);
      }
      attr.needsUpdate=true;b.points.material.opacity=Math.max(0,1-b.age/b.life);
      if(b.age>=b.life){
        fireworksGroup.remove(b.points);b.points.geometry.dispose();b.points.material.dispose();worldBursts.splice(i,1);
      }
    }
  }
  function fireworks(){
    updateWorldFireworks();
    requestAnimationFrame(fireworks);
  }
  function clearWorldFireworks(){
    for(const item of [...worldRockets]){fireworksGroup.remove(item.mesh);item.mesh.geometry.dispose();item.mesh.material.dispose();}
    worldRockets.length=0;
    for(const item of [...worldBursts]){fireworksGroup.remove(item.points);item.points.geometry.dispose();item.points.material.dispose();}
    worldBursts.length=0;
  }
  function formatSpeed(v){if(v<1)return "실시간의 "+v.toFixed(2)+"배";if(v<60)return "1초에 "+v.toFixed(1)+"초";if(v<3600)return "1초에 "+(v/60).toFixed(1)+"분";if(v<86400)return "1초에 "+(v/3600).toFixed(1)+"시간";return "1초에 "+(v/86400).toFixed(1)+"일";}
  function updateSpeedFromSlider(){const value=Number($("timeSpeed").value);timeSpeed=.1*Math.pow(864000,value/1000);$("speedValue").textContent=formatSpeed(timeSpeed);}
  function updatePlayButton(){
    $("playTime").textContent=timePlaying?"Ⅱ 시간 흐름 멈춤":"▶ 시간 흐름 시작";
    $("playTime").setAttribute("aria-pressed",String(timePlaying));
  }
  function applyTime(date){
    selectedTime=date;timePlaying=false;updatePlayButton();updateInputs(date);
    $("timeMode").textContent="선택한 시간";$("timeMode").style.color="#f3c58d";
    setSky(date);clearWorldFireworks();
  }
  function setLive(){
    selectedTime=null;timePlaying=false;updatePlayButton();const now=new Date();updateInputs(now);
    $("timeMode").textContent="실제 시간";$("timeMode").style.color="";setSky(now);clearWorldFireworks();
  }
  $("applyTime").addEventListener("click",()=>{const d=dateTimeToDate();if(!d||Number.isNaN(d.getTime()))return;applyTime(d);});
  $("liveTime").addEventListener("click",setLive);
  $("playTime").addEventListener("click",()=>{
    if(selectedTime===null)selectedTime=new Date();
    timePlaying=!timePlaying;updatePlayButton();
    $("timeMode").textContent=timePlaying?"시간 흐름 재생 중":"선택한 시간";
  });
  $("timeSpeed").addEventListener("input",updateSpeedFromSlider);
  function setPanelVisible(panelId,buttonId,visible,showText,hideText){const panel=$(panelId),button=$(buttonId);panel.classList.toggle("panel-hidden",!visible);button.setAttribute("aria-expanded",String(visible));button.textContent=visible?hideText:showText;}
  $("toggleSkyData").addEventListener("click",()=>setPanelVisible("skyData","toggleSkyData", $("skyData").classList.contains("panel-hidden"),"정보창 보기","정보창 숨기기"));
  $("toggleTimePanel").addEventListener("click",()=>setPanelVisible("timePanel","toggleTimePanel", $("timePanel").classList.contains("panel-hidden"),"시간 조절 보기","시간 조절 숨기기"));
  if(matchMedia("(max-width:700px)").matches){setPanelVisible("skyData","toggleSkyData",false,"정보창 보기","정보창 숨기기");setPanelVisible("timePanel","toggleTimePanel",false,"시간 조절 보기","시간 조절 숨기기");}
  $("showStars").addEventListener("change",()=>{starMat.opacity=$("showStars").checked?1:0;});
  $("showConstellations").addEventListener("change",()=>{constellationGroup.visible=$("showConstellations").checked;});
  root.addEventListener("pointerdown",e=>{dragging=true;pointerX=e.clientX;pointerY=e.clientY;root.setPointerCapture(e.pointerId);});
  root.addEventListener("pointermove",e=>{if(!dragging)return;const dx=e.clientX-pointerX,dy=e.clientY-pointerY;pointerX=e.clientX;pointerY=e.clientY;targetYaw-=dx*.004;targetPitch=Math.max(-1.35,Math.min(1.35,targetPitch+dy*.004));});
  root.addEventListener("pointerup",()=>dragging=false);root.addEventListener("pointercancel",()=>dragging=false);
  root.addEventListener("wheel",e=>{fov=THREE.MathUtils.clamp(fov+e.deltaY*.025,38,88);camera.fov=fov;camera.updateProjectionMatrix();},{passive:true});
  const waterClock=new THREE.Clock();
  function render(){requestAnimationFrame(render);const nowPerf=performance.now(),elapsed=Math.min(100,nowPerf-previousFrame);previousFrame=nowPerf;
    if(selectedTime===null){if(nowPerf-lastSkyUpdate>100){lastSkyUpdate=nowPerf;const d=new Date();setSky(d);updateInputs(d);}}
    else if(timePlaying){selectedTime=new Date(selectedTime.getTime()+elapsed*timeSpeed);if(nowPerf-lastSkyUpdate>25){lastSkyUpdate=nowPerf;updateInputs(selectedTime);setSky(selectedTime);}}
    oceanMat.uniforms.uTime.value=waterClock.getElapsedTime();yaw+=(targetYaw-yaw)*.12;pitch+=(targetPitch-pitch)*.12;updateDirectionLabel();camera.rotation.order="YXZ";camera.rotation.y=yaw;camera.rotation.x=pitch;renderer.render(world,camera);}
  window.addEventListener("resize",resize);resize();const now=new Date();updateInputs(now);setSky(now);updatePlayButton();render();requestAnimationFrame(fireworks);
  $("timeSpeed").value="168";updateSpeedFromSlider();$("timeMode").textContent="시간 흐름 재생 중";
})();