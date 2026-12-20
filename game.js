import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js';

const $ = (id) => document.getElementById(id);
const ui = {
  lobby:$('lobby'), matchmaking:$('matchmaking'), hud:$('gameHud'), modal:$('modalBackdrop'),
  toast:$('toast'), mini:$('miniMapCanvas'), large:$('largeMapCanvas'),
};
const MAPS = [
  {name:'ISLAND TOWN', desc:'COASTAL REGION · CLEAR SKIES', ground:0x747a63, fog:0xb6b8a8, sky:0x87938b, accent:0x667663},
  {name:'DESERT OUTPOST', desc:'ARID FRONTIER · DUST STORM', ground:0x9a835f, fog:0xc2a77e, sky:0xc2a17a, accent:0x866d4e},
  {name:'SNOW PEAKS', desc:'ALPINE RANGE · LIGHT SNOW', ground:0xd3d4cb, fog:0xbcc9d0, sky:0x9daeb5, accent:0x526557},
];
const MODES = [
  {name:'BATTLE ROYALE', desc:'CLASSIC · SQUAD', players:50},
  {name:'CLASH SQUAD', desc:'4V4 · ROUND-BASED', players:8},
  {name:'TRAINING GROUND', desc:'OPEN RANGE · NO PRESSURE', players:12},
];
let mapIndex=0,modeIndex=0,tab='play',gameState='lobby';
let renderer,scene,camera,clock,terrain,player,playerModel,weaponModel,plane,zoneMesh;
let bots=[],loot=[],obstacles=[],decor=[],tracers=[],effects=[];
let yaw=0,pitch=-.12,move={f:0,r:0},keys={},mouseDown=false,mouseLocked=false;
let health=100,armor=75,stamina=100,ammo=30,reserve=120,kills=0,medkits=2,grenades=3,smokes=2;
let matchSeconds=0,zoneRadius=100,zoneTimer=0,fireTimer=0,reloadTimer=0,damageTimer=0,noticeTimer=0,toastTimer=0,gameTimer=null,mouseX=0,mouseY=0;
let isCrouched=false,isProne=false,isAiming=false,inVehicle=false,vehicleSpeed=0,landing=false,playerHeight=0,marker=null;
const worldSize=220, raycaster=new THREE.Raycaster(), forward=new THREE.Vector3(), right=new THREE.Vector3(), tempV=new THREE.Vector3();
const material=(color,roughness=.86,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
const mats={
  dark:material(0x26302b),fabric:material(0x59614e),web:material(0x303a32),skin:material(0x9b8169),helmet:material(0x464f43),metal:material(0x333a37,.38,.72),rubber:material(0x202522),wood:material(0x615644),rock:material(0x686b60),leaf:material(0x344636),leaf2:material(0x4b5a40),sand:material(0xa58c66),snow:material(0xd8dfda),
};
function init(){
  renderer=new THREE.WebGLRenderer({canvas:$('world'),antialias:true,alpha:false});
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.7));renderer.setSize(innerWidth,innerHeight);
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.14;
  scene=new THREE.Scene();clock=new THREE.Clock();camera=new THREE.PerspectiveCamera(62,innerWidth/innerHeight,.1,600);
  buildMap();buildPlayer();buildLobbyExtras();bindEvents();resize();animate();
}
function clearWorld(){
  while(scene.children.length){const o=scene.children[0];scene.remove(o);if(o.geometry)o.geometry.dispose();}
  obstacles=[];decor=[];bots=[];loot=[];tracers=[];effects=[];zoneMesh=null;plane=null;
}
function terrainHeight(x,z){
  const base=(Math.sin(x*.038+z*.014)*1.3+Math.cos(z*.045-x*.022)*1.0+Math.sin((x+z)*.11)*.32);
  if(mapIndex===1)return base*.56+Math.max(0,Math.sin(x*.028)*5-3)+Math.max(0,Math.cos((z+30)*.036)*2.5-2);
  if(mapIndex===2)return base*.38+Math.max(0,Math.sin(x*.027+z*.012)*11-4)+Math.max(0,Math.cos(z*.031)*7-3);
  return base*.55+Math.max(0,Math.sin(x*.021-z*.018)*5-2.7);
}
function terrainColor(x,z){
  const n=(Math.sin(x*.12)*Math.cos(z*.14)+Math.sin((x+z)*.28))*.04;
  if(mapIndex===1)return new THREE.Color().setRGB(.57+n,.45+n,.31+n);
  if(mapIndex===2)return new THREE.Color().setRGB(.72+n,.75+n,.74+n);
  return new THREE.Color().setRGB(.35+n,.39+n,.31+n);
}
function buildMap(){
  clearWorld();const config=MAPS[mapIndex];scene.background=new THREE.Color(config.sky);scene.fog=new THREE.Fog(config.fog,95,260);
  const hemi=new THREE.HemisphereLight(mapIndex===2?0xd9e8ef:0xe6e1ca,0x41483c,2.0);scene.add(hemi);
  const sun=new THREE.DirectionalLight(mapIndex===1?0xffd0a0:0xffe6c6,3.0);sun.position.set(-45,80,32);sun.castShadow=true;sun.shadow.mapSize.set(1536,1536);sun.shadow.camera.left=-115;sun.shadow.camera.right=115;sun.shadow.camera.top=115;sun.shadow.camera.bottom=-115;sun.shadow.bias=-.0002;scene.add(sun);
  const size=worldSize,segments=100,geometry=new THREE.PlaneGeometry(size,size,segments,segments);geometry.rotateX(-Math.PI/2);
  const pos=geometry.attributes.position,colors=[];
  for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i),h=terrainHeight(x,z);pos.setY(i,h);const c=terrainColor(x,z);colors.push(c.r,c.g,c.b);}
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.computeVertexNormals();
  const ground=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1}));ground.receiveShadow=true;scene.add(ground);terrain=ground;
  if(mapIndex===0){createWater();createIslandTown();}
  if(mapIndex===1){createDesert();}
  if(mapIndex===2){createSnow();}
  createBoundary();createZone();
  player=new THREE.Group();scene.add(player);player.position.set(0,terrainHeight(0,0),0);
  addLoot(new THREE.Vector3(3,terrainHeight(3,0),0),'5.56MM AMMO','ammo');
  addLoot(new THREE.Vector3(-3,terrainHeight(-3,1),1),'FIELD MEDKIT','medkit');
}
function createWater(){
  const water=new THREE.Mesh(new THREE.PlaneGeometry(550,550),new THREE.MeshStandardMaterial({color:0x49676d,roughness:.28,metalness:.1,transparent:true,opacity:.9}));water.rotation.x=-Math.PI/2;water.position.y=-1.2;scene.add(water);
  const shore=new THREE.Mesh(new THREE.PlaneGeometry(220,13),material(0xb5a27e,1));shore.rotation.x=-Math.PI/2;shore.position.set(0,-.55,96);scene.add(shore);
}
function createBuilding(x,z,w,d,h,kind='town'){
  const g=new THREE.Group();const main=kind==='desert'?0xa28b66:kind==='snow'?0x756e62:0x77756a;
  const walls=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material(main));walls.position.y=h/2;walls.castShadow=true;walls.receiveShadow=true;g.add(walls);
  const roof=new THREE.Mesh(new THREE.BoxGeometry(w+1,.45,d+1),material(kind==='snow'?0x4b514c:0x393e39));roof.position.y=h+.18;roof.castShadow=true;g.add(roof);
  for(let sx of [-1,1])for(let sy=0;sy<2;sy++){let win=new THREE.Mesh(new THREE.PlaneGeometry(1.05,1.15),material(kind==='desert'?0x36372f:0x354747,.25));win.position.set(sx*(w/2+.011),1.2+sy*1.8,d/2+.012);g.add(win);}
  let door=new THREE.Mesh(new THREE.BoxGeometry(.85,1.8,.12),material(0x423e34));door.position.set(-w*.26,.9,d/2+.07);g.add(door);
  g.position.set(x,terrainHeight(x,z),z);scene.add(g);decor.push(g);obstacles.push({x,z,w:w+1,d:d+1,h:h+1,type:'building'});
  return g;
}
function createTree(x,z,scale=1,snow=false){
  const g=new THREE.Group();const h=4.8*scale;
  const trunk=new THREE.Mesh(new THREE.CylinderGeometry(.18*scale,.29*scale,h*.52,7),material(snow?0x514b3e:0x51483b));trunk.position.y=h*.26;trunk.castShadow=true;g.add(trunk);
  if(mapIndex===1){let crown=new THREE.Mesh(new THREE.SphereGeometry(1.35*scale,8,7),material(0x71694b));crown.position.y=h*.65;crown.scale.y=.8;g.add(crown);}
  else for(let j=0;j<3;j++){const c=new THREE.Mesh(new THREE.ConeGeometry((1.45-j*.27)*scale,(2.25-j*.15)*scale,7),material(snow?0x44554d:(j===1?0x40513c:0x314335)));c.position.y=h*.48+j*.86*scale;c.castShadow=true;g.add(c);if(snow){const cap=new THREE.Mesh(new THREE.ConeGeometry((1.27-j*.26)*scale,(.75)*scale,7),mats.snow);cap.position.y=c.position.y+.38*scale;g.add(cap);}}
  g.position.set(x,terrainHeight(x,z),z);scene.add(g);decor.push(g);obstacles.push({x,z,w:1.2*scale,d:1.2*scale,h:h,type:'tree'});
}
function createRock(x,z,s=1){const mesh=new THREE.Mesh(new THREE.DodecahedronGeometry(s,1),mapIndex===2?mats.snow:mapIndex===1?mats.sand:mats.rock);mesh.position.set(x,terrainHeight(x,z)+s*.45,z);mesh.scale.set(1.3,.8,1);mesh.rotation.set(Math.random(),Math.random(),Math.random());mesh.castShadow=true;scene.add(mesh);decor.push(mesh);obstacles.push({x,z,w:s*2.2,d:s*1.6,h:s});}
function createIslandTown(){
  [[-31,-25,15,12,8],[-11,-32,12,9,7],[20,-28,13,11,8],[34,-8,12,10,6],[-34,8,13,11,7],[0,-7,14,10,8],[22,14,12,10,7],[-24,32,14,10,8],[8,35,13,10,6]].forEach(a=>createBuilding(...a,'town'));
  for(let i=0;i<105;i++){let x=(Math.random()-.5)*190,z=(Math.random()-.5)*190;if(Math.abs(x)<44&&Math.abs(z)<43)continue;if(z>78)continue;createTree(x,z,.65+Math.random()*.65);}
  for(let i=0;i<28;i++){let x=(Math.random()-.5)*190,z=(Math.random()-.5)*190;if(Math.abs(x)<45&&Math.abs(z)<42)continue;createRock(x,z,.5+Math.random()*1.5);}
  createWarehouse(-55,9,21,15,8);createWarehouse(53,-40,18,14,7);
}
function createWarehouse(x,z,w,d,h){const g=new THREE.Group();const base=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material(mapIndex===0?0x666a61:mapIndex===1?0x8c795e:0x686b67));base.position.y=h/2;base.castShadow=true;g.add(base);const roof=new THREE.Mesh(new THREE.BoxGeometry(w+1,1,d+1),material(0x353c38));roof.position.y=h+.35;g.add(roof);for(let n=-1;n<=1;n++){const door=new THREE.Mesh(new THREE.BoxGeometry(2.4,4,.2),material(0x333936));door.position.set(n*w*.28,2,d/2+.11);g.add(door)}g.position.set(x,terrainHeight(x,z),z);scene.add(g);decor.push(g);obstacles.push({x,z,w:w+2,d:d+2,h:h+2,type:'building'});}
function createDesert(){
  [[-34,-31,17,14,7],[-8,-31,16,11,6],[24,-25,18,15,8],[39,8,12,12,6],[-25,12,17,13,7],[0,20,13,11,6]].forEach(a=>createBuilding(...a,'desert'));
  createWarehouse(0,-49,36,13,7);createWarehouse(-51,33,16,13,6);
  for(let i=0;i<42;i++){let x=(Math.random()-.5)*190,z=(Math.random()-.5)*190;if(Math.abs(x)<48&&Math.abs(z)<48)continue;createRock(x,z,.6+Math.random()*2.2);}
  for(let i=0;i<30;i++){const x=(Math.random()-.5)*180,z=(Math.random()-.5)*170;if(Math.abs(x)>46||Math.abs(z)>42)createTree(x,z,.35+Math.random()*.35);}
  const dry=new THREE.Mesh(new THREE.PlaneGeometry(20,170),material(0x8b795e));dry.rotation.x=-Math.PI/2;dry.position.set(63,.05,0);scene.add(dry);
}
function createSnow(){
  [[-30,-35,14,11,8],[0,-28,18,13,9],[32,-20,14,12,7],[-32,5,15,12,8],[15,11,13,10,7],[0,39,19,14,9]].forEach(a=>createBuilding(...a,'snow'));
  for(let i=0;i<130;i++){let x=(Math.random()-.5)*195,z=(Math.random()-.5)*190;if(Math.abs(x)<42&&Math.abs(z)<50)continue;createTree(x,z,.8+Math.random()*.8,true);}
  for(let i=0;i<34;i++){let x=(Math.random()-.5)*190,z=(Math.random()-.5)*180;if(Math.abs(x)<45&&Math.abs(z)<50)continue;createRock(x,z,.8+Math.random()*2);}
  const lake=new THREE.Mesh(new THREE.CircleGeometry(17,48),new THREE.MeshStandardMaterial({color:0xa8bec0,roughness:.26,metalness:.12}));lake.rotation.x=-Math.PI/2;lake.position.set(59,terrainHeight(59,35)+.12,35);scene.add(lake);
}
function createBoundary(){
  const grid=new THREE.GridHelper(220,44,0x888f7c,0x5d6658);grid.position.y=-.15;grid.material.transparent=true;grid.material.opacity=.16;scene.add(grid);
}
function createZone(){
  const points=[];for(let i=0;i<=128;i++){const a=i/128*Math.PI*2;points.push(new THREE.Vector3(Math.cos(a)*zoneRadius,.3,Math.sin(a)*zoneRadius));}
  const geo=new THREE.BufferGeometry().setFromPoints(points);zoneMesh=new THREE.Line(geo,new THREE.LineBasicMaterial({color:0xc7d895,transparent:true,opacity:.8}));scene.add(zoneMesh);
}
function makeOperator(isPlayer=false){
  const group=new THREE.Group(),f=material(isPlayer?0x626950:0x554d42),dark=material(isPlayer?0x303a32:0x383832),skin=mats.skin;
  const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.37,.72,5,8),f);torso.position.y=1.38;torso.castShadow=true;group.add(torso);
  const chest=new THREE.Mesh(new THREE.BoxGeometry(.74,.52,.42),dark);chest.position.set(0,1.52,.04);chest.castShadow=true;group.add(chest);
  for(let i=0;i<4;i++){const pouch=new THREE.Mesh(new THREE.BoxGeometry(.14,.15,.1),material(i%2?0x5c604f:0x424a3c));pouch.position.set(-.23+i*.15,1.49,.28);group.add(pouch);}
  const head=new THREE.Mesh(new THREE.SphereGeometry(.23,10,8),skin);head.position.y=2.06;head.castShadow=true;group.add(head);
  const helmet=new THREE.Mesh(new THREE.SphereGeometry(.26,10,7,0,Math.PI*2,0,Math.PI*.6),mats.helmet);helmet.position.y=2.17;helmet.castShadow=true;group.add(helmet);
  const visor=new THREE.Mesh(new THREE.BoxGeometry(.28,.055,.25),material(0x282f2b,.23,.3));visor.position.set(0,2.1,.19);group.add(visor);
  for(const s of [-1,1]){
    const arm=new THREE.Mesh(new THREE.CapsuleGeometry(.13,.5,4,7),f);arm.position.set(s*.48,1.43,.04);arm.rotation.z=s*.13;arm.castShadow=true;group.add(arm);
    const hand=new THREE.Mesh(new THREE.SphereGeometry(.115,7,6),skin);hand.position.set(s*.48,1.12,.18);group.add(hand);
    const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.17,.61,4,7),dark);leg.position.set(s*.2,.54,0);leg.castShadow=true;group.add(leg);
    const boot=new THREE.Mesh(new THREE.BoxGeometry(.25,.16,.38),mats.rubber);boot.position.set(s*.2,.14,.08);group.add(boot);
  }
  const pack=new THREE.Mesh(new THREE.BoxGeometry(.4,.55,.25),material(0x41483d));pack.position.set(0,1.43,-.29);pack.castShadow=true;group.add(pack);
  const gun=new THREE.Group();const body=new THREE.Mesh(new THREE.BoxGeometry(.13,.12,.76),mats.metal);body.position.z=.2;gun.add(body);const stock=new THREE.Mesh(new THREE.BoxGeometry(.12,.12,.29),mats.dark);stock.position.z=-.31;gun.add(stock);const barrel=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,.5,7),mats.metal);barrel.rotation.x=Math.PI/2;barrel.position.set(0,.01,.79);gun.add(barrel);const grip=new THREE.Mesh(new THREE.BoxGeometry(.08,.2,.1),mats.dark);grip.position.set(0,-.12,.14);gun.add(grip);gun.position.set(.13,1.29,.35);gun.rotation.x=-.06;group.add(gun);
  group.userData={gun,legs:group.children.filter((_,i)=>i>=10&&i<14)};return group;
}
function buildPlayer(){
  if(!player){player=new THREE.Group();scene.add(player);}playerModel=makeOperator(true);player.add(playerModel);player.position.set(0,terrainHeight(0,0),0);player.rotation.y=0;
}
function addVehicle(x,z){
  const g=new THREE.Group(),body=new THREE.Mesh(new THREE.BoxGeometry(3.2,1.15,5.1),material(0x4c584a,.65));body.position.y=1.05;body.castShadow=true;g.add(body);
  const hood=new THREE.Mesh(new THREE.BoxGeometry(3, .45,1.5),material(0x58634f));hood.position.set(0,1.48,1.5);g.add(hood);
  const cabin=new THREE.Mesh(new THREE.BoxGeometry(2.5,1.35,2.15),material(0x39463d,.3,.2));cabin.position.set(0,2.1,-.55);cabin.castShadow=true;g.add(cabin);
  for(const side of [-1,1])for(const zoff of [-1.7,1.7]){const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.53,.53,.32,12),mats.rubber);wheel.rotation.z=Math.PI/2;wheel.position.set(side*1.63,.65,zoff);wheel.castShadow=true;g.add(wheel);}
  g.position.set(x,terrainHeight(x,z),z);scene.add(g);decor.push(g);g.userData.vehicle=true;return g;
}
function buildLobbyExtras(){
  addVehicle(15,9);
  const crate=new THREE.Group(),box=new THREE.Mesh(new THREE.BoxGeometry(1.7,1.25,1.45),material(0x59604b));box.position.y=.65;box.castShadow=true;crate.add(box);const stripe=new THREE.Mesh(new THREE.BoxGeometry(1.72,.12,.1),material(0xb9a777));stripe.position.set(0,.8,.73);crate.add(stripe);crate.position.set(-5,terrainHeight(-5,3),3);scene.add(crate);decor.push(crate);
  // Tall transmission mast gives the lobby a readable military silhouette.
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(.13,.22,10,7),mats.metal);pole.position.set(-43,5,-12);scene.add(pole);decor.push(pole);
}
function buildBots(){
  if(!player)return;const count=modeIndex===1?7:modeIndex===2?10:17;
  for(let i=0;i<count;i++){
    const a=(i/count)*Math.PI*2+(Math.random()-.5)*.4,r=22+Math.random()*65,x=Math.cos(a)*r,z=Math.sin(a)*r;
    if(mapIndex===0&&z>75)continue;
    const bot={group:makeOperator(false),x,z,hp:100,alive:true,think:Math.random()*3,fire:1+Math.random()*3,roam:a+Math.random()*2,hit:0};
    bot.group.position.set(x,terrainHeight(x,z),z);bot.group.rotation.y=Math.atan2(-x,-z);scene.add(bot.group);bots.push(bot);
  }
  const countLoot=mapIndex===2?26:34;
  for(let i=0;i<countLoot;i++){let x=(Math.random()-.5)*150,z=(Math.random()-.5)*150;if(Math.abs(x)<6&&Math.abs(z)<6)continue;const options=[['5.56MM AMMO','ammo'],['FIELD MEDKIT','medkit'],['ARMOR PLATE','armor'],['FRAG GRENADE','grenade']];const item=options[Math.floor(Math.random()*options.length)];addLoot(new THREE.Vector3(x,terrainHeight(x,z),z),item[0],item[1]);}
}
function addLoot(pos,label,type){
  const color=type==='medkit'?0xb8c99a:type==='armor'?0x9ebac2:type==='grenade'?0xcb9b6b:0xc8bc81;
  const g=new THREE.Group();const box=new THREE.Mesh(new THREE.BoxGeometry(.48,.35,.38),material(color));box.position.y=.25;box.castShadow=true;g.add(box);const mark=new THREE.Mesh(new THREE.BoxGeometry(.22,.04,.05),material(0x30352f));mark.position.set(0,.26,.2);g.add(mark);g.position.copy(pos);scene.add(g);loot.push({group:g,label,type,alive:true,phase:Math.random()*6});
}
function updateWorldForMap(){
  $('mapName').textContent=MAPS[mapIndex].name;$('mapDesc').textContent=MAPS[mapIndex].desc;$('mapOverlayName').textContent=MAPS[mapIndex].name;
  $('mapIndex')?.textContent;
  document.querySelectorAll('.map-dots i').forEach((el,i)=>el.classList.toggle('selected',i===mapIndex));
  buildMap();buildPlayer();buildLobbyExtras();
}
function updateMode(){ $('modeName').textContent=MODES[modeIndex].name;$('modeDesc').textContent=MODES[modeIndex].desc; }
function bindEvents(){
  addEventListener('resize',resize);
  $('mapSelector').onclick=()=>{mapIndex=(mapIndex+1)%MAPS.length;updateWorldForMap();toast('DEPLOYMENT AREA UPDATED');};
  $('modeSelector').onclick=()=>openModeModal();
  $('startBtn').onclick=startMatchmaking;$('cancelMatch').onclick=cancelMatchmaking;
  $('settingsQuick').onclick=()=>openPanel('settings');$('operatorBtn').onclick=()=>openPanel('character');$('inviteBtn').onclick=()=>openPanel('squad');$('eventBtn').onclick=()=>openPanel('event');
  $('rotateLeft').onclick=()=>yaw+=.35;$('rotateRight').onclick=()=>yaw-=.35;
  $('modalClose').onclick=closeModal;ui.modal.addEventListener('click',e=>{if(e.target===ui.modal)closeModal();});
  document.querySelectorAll('.nav-item').forEach(el=>el.onclick=()=>{
    document.querySelectorAll('.nav-item').forEach(x=>x.classList.remove('active'));el.classList.add('active');tab=el.dataset.tab;
    if(tab!=='play')openPanel(tab);
  });
  $('mapToggle').onclick=toggleMap;$('closeMap').onclick=toggleMap;$('placeMarker').onclick=()=>toast('CLICK THE MAP TO PLACE A MARKER');
  $('resumeBtn').onclick=resumeGame;$('leaveBtn').onclick=returnLobby;$('resultsLobbyBtn').onclick=returnLobby;
  $('medkitBtn').onclick=useMedkit;$('grenadeBtn').onclick=throwGrenade;$('smokeBtn').onclick=useSmoke;
  $('mobileFire').onpointerdown=e=>{e.preventDefault();shoot();};$('mobileAim').onclick=()=>{isAiming=!isAiming;toast(isAiming?'AIMING':'HIP FIRE');};$('mobileJump').onclick=()=>{keys.Space=true;setTimeout(()=>keys.Space=false,160);};
  addEventListener('keydown',e=>{
    if(['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code))e.preventDefault();keys[e.code]=true;
    if(e.repeat)return;
    if(e.code==='Escape'){if(!$('pausePanel').classList.contains('hidden'))resumeGame();else if(gameState==='match'||gameState==='insertion')pauseGame();else closeModal();}
    if(e.code==='KeyM'&&gameState==='match')toggleMap();if(e.code==='KeyR'&&gameState==='match')reloadWeapon();
    if(e.code==='KeyQ'&&gameState==='match')useMedkit();if(e.code==='KeyG'&&gameState==='match')throwGrenade();
    if(e.code==='KeyF'&&gameState==='match')interact();if(e.code==='KeyC'&&gameState==='match'){isCrouched=!isCrouched;isProne=false;}
    if(e.code==='KeyZ'&&gameState==='match'){isProne=!isProne;isCrouched=false;}
    if(e.code==='Space'&&gameState==='match'&&!landing)player.userData.jump=5.5;
  });
  addEventListener('keyup',e=>keys[e.code]=false);
  const canvas=$('world');canvas.addEventListener('pointerdown',e=>{if(gameState==='match'){if(e.button===0){mouseDown=true;shoot();}if(e.button===2)isAiming=true;}else if(gameState==='lobby'){mouseX=e.clientX;yaw+=(e.clientX-innerWidth*.52)*.0004;}});
  addEventListener('pointerup',e=>{if(e.button===0)mouseDown=false;if(e.button===2)isAiming=false;});
  canvas.addEventListener('contextmenu',e=>e.preventDefault());
  canvas.addEventListener('pointermove',e=>{if(gameState==='match'&&mouseLocked){yaw-=e.movementX*.0022;pitch=THREE.MathUtils.clamp(pitch-e.movementY*.0018,-.52,.38);}else if(gameState==='lobby'&&e.buttons===1){yaw+=(e.clientX-mouseX)*.006;mouseX=e.clientX;}});
  canvas.addEventListener('click',()=>{if(gameState==='match'&&!mouseLocked&&innerWidth>700){canvas.requestPointerLock?.();}});
  $('largeMapCanvas').addEventListener('click',e=>{const r=e.currentTarget.getBoundingClientRect(),nx=(e.clientX-r.left)/r.width,nz=(e.clientY-r.top)/r.height;marker={x:(nx-.5)*worldSize,z:(nz-.5)*worldSize};toast('WAYPOINT MARKED');drawMapCanvas($('largeMapCanvas'),true);});
  document.addEventListener('pointerlockchange',()=>mouseLocked=document.pointerLockElement===canvas);
  let joy=$('joystick'),joyKnob=joy.querySelector('.joy-knob'),joyPointer=null;
  joy.onpointerdown=e=>{joyPointer=e.pointerId;joy.setPointerCapture(e.pointerId);updateJoy(e);};
  joy.onpointermove=e=>{if(e.pointerId===joyPointer)updateJoy(e);};
  joy.onpointerup=e=>{joyPointer=null;move.f=move.r=0;joyKnob.style.transform='translate(0,0)';};
  function updateJoy(e){const r=joy.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.max(1,Math.hypot(dx,dy)),k=Math.min(30,len)/len;move.r=dx/30;move.f=-dy/30;joyKnob.style.transform=`translate(${dx*k}px,${dy*k}px)`;}
}
function openModal(title,eyebrow,html){$('modalTitle').textContent=title;$('modalEyebrow').textContent=eyebrow; $('modalBody').innerHTML=html;ui.modal.classList.remove('hidden');}
function closeModal(){ui.modal.classList.add('hidden');}
function openModeModal(){openModal('CHOOSE YOUR OPERATION','MATCH TYPE',MODES.map((m,i)=>`<button class="option-button ${i===modeIndex?'selected':''}" data-mode="${i}"><span><b>${m.name}</b><small>${m.desc}</small></span><em>${i===modeIndex?'SELECTED':'SELECT'}</em></button>`).join(''));document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>{modeIndex=+b.dataset.mode;updateMode();closeModal();});}
function openPanel(which){
  if(which==='settings'){
    openModal('FIELD SETTINGS','CONFIGURATION',`<div class="setting-row"><span>Graphics quality</span><select><option>High</option><option>Balanced</option><option>Performance</option></select></div><div class="setting-row"><span>Mouse sensitivity</span><input type="range" min="1" max="100" value="48"></div><div class="setting-row"><span>Master volume</span><input type="range" min="0" max="100" value="72"></div><div class="setting-row"><span>Custom HUD layout</span><button class="option-button" style="padding:7px 10px">EDIT HUD</button></div><button class="modal-action" id="settingsSave">SAVE CHANGES</button>`);$('settingsSave').onclick=()=>{closeModal();toast('SETTINGS SAVED');};
  }else if(which==='character'){
    openModal('SELECT OPERATOR','PERSONNEL',`<button class="option-button selected"><span><b>RAVEN</b><small>RECON · ACTIVE OPERATOR</small></span><em>ACTIVE</em></button><button class="option-button" data-operator="MASON"><span><b>MASON</b><small>ASSAULT · BREACH SPECIALIST</small></span><em>SELECT</em></button><button class="option-button" data-operator="NOMAD"><span><b>NOMAD</b><small>SUPPORT · FIELD MEDIC</small></span><em>SELECT</em></button><p class="modal-copy">Every operator is trained for hostile terrain. Choose your field identity before deployment.</p>`);document.querySelectorAll('[data-operator]').forEach(b=>b.onclick=()=>{toast(`${b.dataset.operator} UNLOCKED SOON`);});
  }else if(which==='loadout'){
    openModal('WEAPONS & LOADOUT','ARMORY',`<button class="option-button selected"><span><b>M4A1 · ASSAULT RIFLE</b><small>5.56MM · OPTIC / VERTICAL GRIP</small></span><em>EQUIPPED</em></button><button class="option-button"><span><b>MP5 · SUBMACHINE GUN</b><small>9MM · COMPACT / FAST HANDLING</small></span><em>SELECT</em></button><button class="option-button"><span><b>M24 · MARKSMAN RIFLE</b><small>7.62MM · HIGH VELOCITY</small></span><em>SELECT</em></button><p class="modal-copy">Primary weapon · M4A1 &nbsp; / &nbsp; Sidearm · P18C &nbsp; / &nbsp; Utility · Frag grenade</p>`);
  }else if(which==='vault'){
    openModal('FIELD INVENTORY','VAULT',`<div class="option-button"><span><b>OPERATOR SKIN</b><small>RANGER · FIELD ISSUE</small></span><em>1 ITEM</em></div><div class="option-button"><span><b>WEAPON SKINS</b><small>MATTE OLIVE · M4A1</small></span><em>3 ITEMS</em></div><div class="option-button"><span><b>SUPPLY TOKENS</b><small>AVAILABLE FOR CONTRACTS</small></span><em>1,250</em></div>`);
  }else if(which==='squad'){
    openModal('SQUAD DEPLOYMENT','TEAM UP',`<p class="modal-copy">Your fireteam is open. Invite an operator by callsign to join the deployment.</p><div class="setting-row"><span>RAVEN_07 · YOU</span><em>LEADER</em></div><div class="setting-row"><span>OPEN SLOT 02</span><button class="option-button" style="padding:7px 10px">＋ INVITE</button></div><div class="setting-row"><span>OPEN SLOT 03</span><button class="option-button" style="padding:7px 10px">＋ INVITE</button></div><button class="modal-action" id="inviteSend">COPY INVITE CODE</button>`);$('inviteSend').onclick=()=>{closeModal();toast('INVITE CODE COPIED · RAVEN-042');};
  }else if(which==='event'){
    openModal('IRON HORIZON','LIMITED OPERATION',`<p class="modal-copy">A hostile force has established an outpost in the region. Complete field contracts, secure supply drops, and earn the Iron Horizon operator patch.</p><div class="setting-row"><span>CONTRACTS COMPLETED</span><b>02 / 06</b></div><div class="setting-row"><span>OPERATION REWARD</span><b>RECON PATCH</b></div>`);
  }
}
function toast(msg){ui.toast.textContent=msg;ui.toast.classList.add('show');toastTimer=2.2;}
function showNotice(msg,duration=2.2){$('centerNotice').textContent=msg;noticeTimer=duration;}
function startMatchmaking(){
  closeModal();gameState='matchmaking';ui.lobby.classList.add('hidden');ui.hud.classList.add('hidden');ui.matchmaking.classList.remove('hidden');
  $('matchMode').textContent=MODES[modeIndex].name;$('matchMap').textContent=MAPS[mapIndex].name;$('matchPlayers').textContent=`1 / ${MODES[modeIndex].players}`;
  let t=0;clearInterval(gameTimer);gameTimer=setInterval(()=>{t++;const messages=['Finding a suitable operation...','Synchronizing squad loadouts...','Transport inbound. Stand by.'];$('matchStatus').textContent=messages[Math.min(t-1,2)];$('matchPlayers').textContent=`${Math.min(1+t*7,MODES[modeIndex].players)} / ${MODES[modeIndex].players}`;if(t>=3){clearInterval(gameTimer);enterMatch();}},850);
}
function cancelMatchmaking(){clearInterval(gameTimer);gameState='lobby';ui.matchmaking.classList.add('hidden');ui.lobby.classList.remove('hidden');}
function enterMatch(){
  ui.matchmaking.classList.add('hidden');ui.lobby.classList.add('hidden');ui.hud.classList.remove('hidden');
  gameState=modeIndex===2?'match':'insertion';matchSeconds=0;health=100;armor=75;stamina=100;ammo=30;reserve=120;kills=0;zoneRadius=100;zoneTimer=0;medkits=2;grenades=3;smokes=2;landing=modeIndex!==2;playerHeight=modeIndex===2?0:26;
  buildMap();buildPlayer();buildLobbyExtras();buildBots();player.position.y=terrainHeight(player.position.x,player.position.z)+playerHeight;
  $('phaseLabel').textContent=modeIndex===2?'TRAINING RANGE':'INSERTION PHASE';$('phaseSub').textContent=modeIndex===2?'MOVE · TEST YOUR WEAPONS · PRACTICE':'ELIMINATE HOSTILES · BE THE LAST SQUAD';
  if(modeIndex===2){playerHeight=0;landing=false;showNotice('TRAINING RANGE · WEAPONS LIVE',3);}else showNotice('TRANSPORT INBOUND · DROP WHEN READY',3);
  $('survivorCount').textContent=MODES[modeIndex].players;$('killCount').textContent='0';$('matchClock').textContent='00:00';refreshHud();if(modeIndex!==2)createPlane();
}
function createPlane(){
  const group=new THREE.Group(),body=new THREE.Mesh(new THREE.CylinderGeometry(.42,.55,13,9),material(0x687164,.5,.5));body.rotation.z=Math.PI/2;group.add(body);
  for(const s of [-1,1]){const wing=new THREE.Mesh(new THREE.BoxGeometry(3,.13,24),material(0x737b6d));wing.position.set(s*1.1,0,0);group.add(wing);}
  group.position.set(-80,31,-55);group.rotation.y=.8;scene.add(group);plane=group;
}
function cancelPlane(){if(plane){scene.remove(plane);plane=null;}}
function returnLobby(){
  document.exitPointerLock?.();ui.hud.classList.add('hidden');ui.matchmaking.classList.add('hidden');$('pausePanel').classList.add('hidden');$('resultsPanel').classList.add('hidden');ui.lobby.classList.remove('hidden');
  gameState='lobby';inVehicle=false;isAiming=false;landing=false;zoneRadius=100;playerHeight=0;cancelPlane();buildMap();buildPlayer();buildLobbyExtras();
}
function pauseGame(){gameState='paused';$('pausePanel').classList.remove('hidden');document.exitPointerLock?.();}
function resumeGame(){if(gameState==='paused'){gameState=landing?'insertion':'match';$('pausePanel').classList.add('hidden');}}
function finishMatch(win=false){gameState='results';document.exitPointerLock?.();$('resultsPanel').classList.remove('hidden');$('resultTitle').textContent=win?'VICTORY':'MISSION OVER';$('resultKills').textContent=kills;}
function toggleMap(){const el=$('mapOverlay');el.classList.toggle('hidden');if(!el.classList.contains('hidden'))drawMapCanvas($('largeMapCanvas'),true);}
function useMedkit(){if(medkits<1){toast('NO MEDKITS LEFT');return;}if(health>=100){toast('HEALTH ALREADY FULL');return;}medkits--;health=Math.min(100,health+45);refreshHud();toast('MEDKIT USED · +45 HP');}
function useSmoke(){if(smokes<1){toast('NO SMOKE GRENADES LEFT');return;}smokes--;refreshHud();const puff=new THREE.Mesh(new THREE.SphereGeometry(3,10,8),new THREE.MeshBasicMaterial({color:0xbfc6bf,transparent:true,opacity:.32,depthWrite:false}));puff.position.copy(player.position).add(new THREE.Vector3(1,1,1));scene.add(puff);effects.push({mesh:puff,time:8,smoke:true});toast('SMOKE DEPLOYED');}
function throwGrenade(){if(grenades<1){toast('NO FRAG GRENADES LEFT');return;}grenades--;refreshHud();const g=new THREE.Mesh(new THREE.SphereGeometry(.15,8,7),material(0x424a3f,.45,.5));g.position.copy(player.position).add(new THREE.Vector3(0,1.3,0));scene.add(g);const dir=new THREE.Vector3(Math.sin(yaw),.4,Math.cos(yaw)).normalize();effects.push({mesh:g,time:1.15,grenade:true,velocity:dir.multiplyScalar(15)});toast('FRAG OUT');}
function reloadWeapon(){if(reloadTimer>0||ammo===30||reserve<=0)return;reloadTimer=1.55;showNotice('RELOADING',1.4);setTimeout(()=>{if(gameState==='match'||gameState==='insertion'){const n=Math.min(30-ammo,reserve);ammo+=n;reserve-=n;refreshHud();}},1550);}
function refreshHud(){
  $('healthFill').style.width=`${health}%`;$('healthText').textContent=Math.ceil(health);$('armorFill').style.width=`${armor}%`;$('armorText').textContent=Math.ceil(armor);$('staminaText').textContent=Math.ceil(stamina);
  $('ammoCurrent').textContent=ammo;$('ammoReserve').textContent=reserve;$('medkitCount').textContent=medkits;$('grenadeCount').textContent=grenades;$('smokeCount').textContent=smokes;$('killCount').textContent=kills;
  $('survivorCount').textContent=Math.max(1,MODES[modeIndex].players-kills);$('ammoBar').style.background=`linear-gradient(90deg,#cbd3ac ${ammo/30*100}%,#586052 ${ammo/30*100}%)`;
}
function takeDamage(amount){if(gameState!=='match'&&gameState!=='insertion')return;const absorbed=Math.min(armor,amount*.65);armor-=absorbed;health-=amount-absorbed;refreshHud();if(health<=0){health=0;refreshHud();finishMatch(false);}}
function applyCollision(pos){
  const radius=.42;let x=pos.x,z=pos.z;
  for(const o of obstacles){const hx=o.w/2+radius,hz=o.d/2+radius,dx=x-o.x,dz=z-o.z;if(Math.abs(dx)<hx&&Math.abs(dz)<hz){if(Math.abs(dx/hx)>Math.abs(dz/hz))x=o.x+Math.sign(dx||1)*hx;else z=o.z+Math.sign(dz||1)*hz;}}
  return new THREE.Vector3(THREE.MathUtils.clamp(x,-worldSize/2+2,worldSize/2-2),pos.y,THREE.MathUtils.clamp(z,-worldSize/2+2,worldSize/2-2));
}
function interact(){
  if(inVehicle){inVehicle=false;toast('EXITED VEHICLE');return;}
  for(const item of loot){if(!item.alive)continue;if(item.group.position.distanceTo(player.position)<3.2){item.alive=false;scene.remove(item.group);if(item.type==='ammo')reserve+=30;if(item.type==='medkit')medkits++;if(item.type==='armor')armor=Math.min(100,armor+25);if(item.type==='grenade')grenades++;refreshHud();toast(`PICKED UP · ${item.label}`);return;}}
  for(const obj of decor){if(obj.userData.vehicle&&obj.position.distanceTo(player.position)<4){inVehicle=true;toast('VEHICLE READY · SHIFT TO ACCELERATE');return;}}
  toast('NOTHING IN REACH');
}
function shoot(){
  if(gameState!=='match'||reloadTimer>0||fireTimer>0)return;
  if(ammo<=0){reloadWeapon();return;}ammo--;fireTimer=.115;refreshHud();
  if(playerModel?.userData.gun){playerModel.userData.gun.rotation.x=-.06-.18;setTimeout(()=>{if(playerModel?.userData.gun)playerModel.userData.gun.rotation.x=-.06;},70);}
  const origin=camera.position.clone(),dir=new THREE.Vector3(0,0,-1).applyQuaternion(camera.quaternion).normalize();
  raycaster.set(origin,dir);raycaster.far=130;const targets=[];for(const b of bots)if(b.alive)targets.push(b.group);
  const hits=raycaster.intersectObjects(targets,true);let end=origin.clone().addScaledVector(dir,95);
  if(hits.length){const hit=hits[0];end.copy(hit.point);const bot=bots.find(b=>b.alive&&b.group===hit.object.parent||b.alive&&b.group.getObjectById(hit.object.id));if(bot){bot.hp-=Math.max(28,52-origin.distanceTo(hit.point)*.12);bot.hit=.16;if(bot.hp<=0){bot.alive=false;scene.remove(bot.group);kills++;refreshHud();showNotice('HOSTILE ELIMINATED',1.6);if(Math.random()<.65)addLoot(new THREE.Vector3(bot.x,terrainHeight(bot.x,bot.z),bot.z),'5.56MM AMMO','ammo');}}}
  const tracerGeo=new THREE.BufferGeometry().setFromPoints([origin,end]);const tracer=new THREE.Line(tracerGeo,new THREE.LineBasicMaterial({color:0xffe6aa,transparent:true,opacity:.8}));scene.add(tracer);tracers.push({mesh:tracer,time:.055});
}
function resize(){
  if(!renderer||!camera)return;
  renderer.setSize(innerWidth,innerHeight);
  camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
}
function drawMapCanvas(canvas,large=false){
  if(!canvas)return;
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height,scale=w/worldSize;
  ctx.clearRect(0,0,w,h);
  ctx.fillStyle=mapIndex===1?'#8f7b5b':mapIndex===2?'#bdc7c7':'#69735f';ctx.fillRect(0,0,w,h);
  ctx.strokeStyle='rgba(224,230,210,.18)';ctx.lineWidth=1;
  for(let i=0;i<=10;i++){const p=i*w/10;ctx.beginPath();ctx.moveTo(p,0);ctx.lineTo(p,h);ctx.moveTo(0,p);ctx.lineTo(w,p);ctx.stroke();}
  ctx.strokeStyle='rgba(213,229,164,.9)';ctx.lineWidth=large?2:1;ctx.beginPath();ctx.arc(w/2,h/2,zoneRadius*scale,0,Math.PI*2);ctx.stroke();
  ctx.fillStyle='#dce5b0';for(const b of bots){if(!b.alive)continue;ctx.beginPath();ctx.arc(w/2+b.x*scale,h/2+b.z*scale,large?3:2,0,Math.PI*2);ctx.fill();}
  ctx.fillStyle='#f2f0e9';ctx.beginPath();ctx.arc(w/2+player.position.x*scale,h/2+player.position.z*scale,large?5:3,0,Math.PI*2);ctx.fill();
  if(marker){ctx.strokeStyle='#e48d5f';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(w/2+marker.x*scale-7,h/2+marker.z*scale);ctx.lineTo(w/2+marker.x*scale+7,h/2+marker.z*scale);ctx.moveTo(w/2+marker.x*scale,h/2+marker.z*scale-7);ctx.lineTo(w/2+marker.x*scale,h/2+marker.z*scale+7);ctx.stroke();}
}
function animate(){
  requestAnimationFrame(animate);
  if(!renderer||!scene||!camera)return;
  const dt=Math.min(clock.getDelta(),.05);
  if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)ui.toast.classList.remove('show');}
  if(noticeTimer>0){noticeTimer-=dt;if(noticeTimer<=0)$('centerNotice').textContent='';}
  if(reloadTimer>0){reloadTimer-=dt;if(reloadTimer<0)reloadTimer=0;}
  if(fireTimer>0){fireTimer-=dt;if(fireTimer<0)fireTimer=0;}
  if(gameState==='match'||gameState==='insertion'||gameState==='paused'){
    matchSeconds+=gameState==='paused'?0:dt;
    const m=Math.floor(matchSeconds/60),s=Math.floor(matchSeconds%60);
    $('matchClock').textContent=`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  }
  if(gameState==='lobby'){
    if(player){player.rotation.y=yaw;}
    const radius=31,cx=Math.sin(yaw)*radius,cz=Math.cos(yaw)*radius;
    camera.position.set(cx,8+terrainHeight(cx,cz)*.08,cz);camera.lookAt(0,terrainHeight(0,0)+2.2,0);
  }else if(gameState==='match'||gameState==='insertion'||gameState==='paused'){
    updateMatch(dt);
  }
  for(let i=tracers.length-1;i>=0;i--){tracers[i].time-=dt;if(tracers[i].time<=0){scene.remove(tracers[i].mesh);tracers.splice(i,1);}}
  for(let i=effects.length-1;i>=0;i--){const e=effects[i];e.time-=dt;if(e.grenade&&e.velocity){e.velocity.y-=12*dt;e.mesh.position.addScaledVector(e.velocity,dt);if(e.mesh.position.y<terrainHeight(e.mesh.position.x,e.mesh.position.z)+.15){e.mesh.position.y=terrainHeight(e.mesh.position.x,e.mesh.position.z)+.15;e.velocity.set(0,0,0);}}else if(e.smoke){e.mesh.scale.multiplyScalar(1+dt*.22);e.mesh.position.y+=dt*.08;}if(e.time<=0){if(e.grenade){for(const b of bots){if(b.alive&&b.group.position.distanceTo(e.mesh.position)<7){b.hp-=55;if(b.hp<=0){b.alive=false;scene.remove(b.group);kills++;refreshHud();}}}}scene.remove(e.mesh);effects.splice(i,1);}}
  drawMapCanvas(ui.mini,false);
  renderer.render(scene,camera);
}
function updateMatch(dt){
  if(gameState==='paused'||!player)return;
  if(landing){
    if(plane){plane.position.x+=dt*12;plane.position.z+=dt*8;}
    if(player.userData.jump){
      playerHeight-=dt*18;playerHeight=THREE.MathUtils.max(0,playerHeight);
      if(playerHeight<=0){landing=false;gameState='match';if(plane)cancelPlane();showNotice('TOUCHDOWN',2);}
    }else{
      player.position.x+=Math.sin(yaw)*dt*15;player.position.z+=Math.cos(yaw)*dt*15;
    }
  }
  let forwardMove=(keys.KeyW?1:0)-(keys.KeyS?1:0)+move.f;
  let rightMove=(keys.KeyD?1:0)-(keys.KeyA?1:0)+move.r;
  const sprint=keys.ShiftLeft||keys.ShiftRight;
  if(sprint&&stamina>0&&Math.abs(forwardMove)>0){stamina=Math.max(0,stamina-dt*18);}else{stamina=Math.min(100,stamina+dt*10);}
  const speed=(inVehicle?16:sprint?7.8:isCrouched?3.2:isProne?1.7:5.2)*(isAiming?.72:1);
  forward.set(-Math.sin(yaw),0,-Math.cos(yaw));right.set(-Math.cos(yaw),0,Math.sin(yaw));
  const desired=new THREE.Vector3().addScaledVector(forward,forwardMove).addScaledVector(right,rightMove);
  if(desired.lengthSq()>1)desired.normalize();
  if(landing){forwardMove=0;rightMove=0;}
  if(!landing&&desired.lengthSq()>0){const next=player.position.clone().addScaledVector(desired,dt*speed);next.y=terrainHeight(next.x,next.z)+(isCrouched?.45:isProne?.12:.1)+playerHeight;player.position.copy(applyCollision(next));player.rotation.y=yaw+Math.PI;}
  if(player.userData.jump&&!landing){playerHeight+=player.userData.jump*dt;player.userData.jump-=dt*12;if(playerHeight<=0){playerHeight=0;player.userData.jump=0;}}
  if(!inVehicle){player.position.y=terrainHeight(player.position.x,player.position.z)+(isCrouched?.45:isProne?.12:.1)+playerHeight;}else{const nearest=decor.find(o=>o.userData.vehicle&&o.position.distanceTo(player.position)<5);if(nearest){nearest.position.copy(player.position);nearest.position.y=terrainHeight(nearest.position.x,nearest.position.z);}}
  const cameraHeight=isProne?1.05:isCrouched?1.35:1.85;const target=new THREE.Vector3();target.set(player.position.x-Math.sin(yaw)*4.8,player.position.y+cameraHeight+pitch*5,player.position.z-Math.cos(yaw)*4.8);camera.position.lerp(target,1-Math.pow(.001,dt));
  const look=new THREE.Vector3(player.position.x+Math.sin(yaw)*20,player.position.y+cameraHeight+pitch*12,player.position.z+Math.cos(yaw)*20);camera.lookAt(look);
  for(const bot of bots){if(!bot.alive)continue;bot.think-=dt;if(bot.think<=0){bot.think=1+Math.random()*2;bot.roam+=Math.random()*2-1;}bot.x+=Math.cos(bot.roam)*dt*.8;bot.z+=Math.sin(bot.roam)*dt*.8;bot.x=THREE.MathUtils.clamp(bot.x,-95,95);bot.z=THREE.MathUtils.clamp(bot.z,-95,95);bot.group.position.set(bot.x,terrainHeight(bot.x,bot.z),bot.z);bot.group.rotation.y=Math.atan2(player.position.x-bot.x,player.position.z-bot.z);if(bot.hit>0)bot.hit-=dt;if(bot.group.position.distanceTo(player.position)<18&&bot.fire<=0){takeDamage(2+Math.random()*3);bot.fire=1.2+Math.random()*2;}bot.fire-=dt;}
  for(const item of loot){if(item.alive){item.phase+=dt;item.group.position.y=terrainHeight(item.group.position.x,item.group.position.z)+.08+Math.sin(item.phase*2)*.06;item.group.rotation.y+=dt*.45;}}
  zoneTimer+=dt;if(zoneTimer>35&&zoneRadius>28){zoneRadius-=dt*.65;zoneTimer=34;if(zoneMesh){zoneMesh.scale.set(zoneRadius/100,1,zoneRadius/100);$('zoneWarning').classList.remove('hidden');} }else{$('zoneWarning').classList.add('hidden');}
  if(player.position.length()>zoneRadius){takeDamage(dt*2);}
  if(bots.filter(b=>b.alive).length===0&&modeIndex!==2){finishMatch(true);}else if(kills>=MODES[modeIndex].players-1&&modeIndex!==2){finishMatch(true);}
  if(mouseDown&&gameState==='match')shoot();
  refreshHud();
}
init();
