// Painted equipment at inventory resolution. Use a separate small silhouette for
// voxel extrusion so a large preview doesn't increase the held mesh budget.
const cache = new Map();
const gems = { staff_fire:'#ff6a26', staff_frost:'#70e7ff', staff_storm:'#b690ff', staff_life:'#77ef8b' };
const blades = ['sword_wood','sword_iron','sword_crystal','steel_sword','nano_blade'];
const tools = ['axe_stone','pickaxe_iron','pickaxe_stone','battle_axe','shovel'];
const guns = ['rifle','machine_gun','blunderbuss','musket','laser_rifle','flamethrower','rocket_launcher'];
export function equipment(id) {
  if (cache.has(id)) return cache.get(id);
  if (!blades.includes(id) && !tools.includes(id) && !guns.includes(id) && !gems[id] &&
      !['bow','crossbow','recall_mirror','blueprint_frame'].includes(id)) return null;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 160;
  const c = canvas.getContext('2d');
  c.translate(80,80);
  c.rotate(-Math.PI/4);
  c.lineJoin='round';
  const grad = (y,r,colors) => {
    const g=c.createLinearGradient(0,y-r,0,y+r);
    colors.forEach((col,i) => g.addColorStop(i/(colors.length-1),col));
    return g;
  };
  const metal=['#4c5a67','#ffffff','#b6c9d6','#6a8098','#3b4552','#becedb'];
  const brass=['#76422a','#fff2ad','#d69a46','#835128','#492d21','#ebb15c'];
  const wood=['#512c1d','#e7ac60','#ba733d','#965128','#5b331f','#361d15'];
  const ink='#211914', gold=grad(0,9,brass), steel=grad(0,12,metal);
  function shape(d,fill,line=ink,width=2) {
    const p=new Path2D(d);
    if (fill) { c.fillStyle=fill; c.fill(p); }
    if (line) { c.strokeStyle=line; c.lineWidth=width; c.stroke(p); }
  }
  const rect=(x,y,w,h,fill) => shape('M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'Z',fill);
  function gem(x,y,r,color) {
    const g=c.createRadialGradient(x-r*.3,y-r*.45,0,x,y,r);
    g.addColorStop(0,'white'); g.addColorStop(.4,color); g.addColorStop(1,'#141832');
    c.beginPath(); c.arc(x,y,r,0,Math.PI*2); c.fillStyle=g;c.fill();
    c.strokeStyle='#ffdb81';c.lineWidth=1.7;c.stroke();
  }
  function handle(end) {
    rect(-86,-5,end+86,10,grad(0,5,wood));
    rect(-87,-7,9,14,gold);
    for (let x=-77;x<-43;x+=5) shape('M'+x+' -6l4 12',null,'#361e18',3);
    rect(-44,-7,6,14,gold);
  }
  if (blades.includes(id)) {
    const timber=id==='sword_wood', magic=id==='sword_crystal'||id==='nano_blade';
    handle(-29);
    const colors=timber?wood:magic?['#fafcff','#92ffff','#6b98ff','#6644e1','#371766','#9d8bff']:metal;
    shape('M-33 -11L55 -9 95 0 55 9-33 11Z',grad(0,11,colors));
    shape('M-30 -9L55 -7 91 0 46 -4-30 -5Z',timber?'#ffd38b':'#fff',null);
    shape('M-31 0L75 0 47 5-31 6Z','#10162862',null);
    for (let i=0;i<9;i++) shape('M'+(i*8-26)+' -6l-5 10',null,'#ffffff4d',.8);
    if (timber) shape('M-31 -2Q-5 -4 8 -2T65 -1M-18 4Q4 6 39 3M-14 -3q9 -2 14 0Q-5 0 -14 -3',null,'#774121',1);
    shape('M-43 -28L-30 -23 -26 -9 -22 0 -26 9 -30 23 -43 28 -39 16 -38 0 -39 -16Z',grad(0,28,timber?wood:brass));
    gem(-32,0,7,magic?'#84efff':timber?'#ffb45d':'#49adb9');
  } else if (tools.includes(id)) {
    handle(66);
    const alloy=grad(0,40,id.endsWith('stone')?['#545762','#c7c1ad','#77756c','#353433','#9f9e8e']:metal);
    if (id.startsWith('pick')) {
      shape('M5 -56Q42 -53 59 -13L61 9Q55 41 6 57L32 29 39 8 39 -10 28 -34Z',alloy);
      shape('M7 -54Q37 -49 49 -15L42 -12Z','#fffa',null);
    } else if (id==='shovel') {
      shape('M24 -9Q48 -28 74 -21L93 0 74 21Q48 28 24 9Z',alloy);
      shape('M26 0L77 0 35 -8Z','#fffb',null);
    } else for (const side of id==='battle_axe'?[1,-1]:[1]) {
      c.save();c.scale(1,side);
      shape('M36 3L34 -14Q32 -29 11 -34Q41 -56 69 -44L76 -32 62 -19 60 3Z',alloy);
      shape('M12 -34Q40 -54 69 -44L71 -39Q40 -44 20 -31Z','#eff7fe',null);
      c.restore();
    }
    rect(36,-11,22,22,steel);gem(47,0,4,'#ffbf64');
  } else if (gems[id] || id==='recall_mirror') {
    const mirror=id==='recall_mirror',color=gems[id]||'#44bfff';
    handle(44);
    for(let x=-25;x<42;x+=14) rect(x,-6,4,12,gold);
    shape('M18 0Q38 -6 37 -23L56 -32 45 -15 57 -9 57 9 45 15 56 32 37 23Q38 6 18 0Z',grad(0,32,brass));
    gem(59,0,mirror?30:19,color);
    if(!mirror) shape('M44 0L61 -14 89 0 61 14Z',grad(0,14,['white',color,'#363052']),'#fff9',1);
    else shape('M41 -12L72 17M43 -19L74 10',null,'#fffa',4);
  } else if (id==='bow'||id==='crossbow') {
    if(id==='crossbow') { handle(73);rect(-20,-8,66,16,steel); }
    else c.rotate(Math.PI/2);
    const x=id==='bow'?18:30;
    c.translate(x,0);
    shape('M-32 -69L-58 0 -32 69',null,'#f5dfaf',1.6);
    shape('M-32 -69Q10 -49 6 -10L6 10Q10 49 -32 69Q-2 43 -4 10L-4 -10Q-2 -43 -32 -69Z',grad(0,68,wood));
    rect(-6,-14,13,28,gold);
    shape('M-58 0H48',null,'#f2b458',3);
    shape('M34 -6L52 0 34 6Z',steel);
  } else if (id==='blueprint_frame') {
    c.rotate(Math.PI/4);
    rect(-58,-53,116,106,'#1d517e');
    for(let i=-40;i<=40;i+=10) shape('M'+i+' -46v92M-52 '+i+'h104',null,'#caf6ff55',1);
    shape('M-38 -5L0 -34 38 -5 26 -5 26 30 -26 30 -26 -5ZM-6 30V8H7V30',null,'#f5ffff',4);
    for(const x of [-64,51])rect(x,-59,13,118,grad(0,60,brass));
  } else {
    const long=id==='rocket_launcher', dark=grad(0,10,['#20242c','#89949e','#485562','#1d2228']);
    shape('M-83 -8L-23 -9 33 -5 35 8 -40 11 -81 24Z',grad(5,20,wood));
    rect(-40,-12,119,10,dark);
    rect(-35,-12,52,22,steel);
    rect(73,-14,12,14,gold);
    if(id==='blunderbuss') shape('M51 -11L80 -22 80 6 51 -3Z',steel);
    if(id==='rifle'||id==='laser_rifle')rect(-24,-25,56,10,dark);
    if(id==='machine_gun'||id==='flamethrower')rect(-5,9,22,29,dark);
    if(long)rect(-58,-19,133,34,grad(0,18,['#474739','#919769','#292f23']));
    for(let i=0;i<4;i++)rect(17+7*i,-12,4,11,id==='laser_rifle'?'#47ebff':dark);
    gem(-23,-1,4,'#efa857');
  }
  cache.set(id,canvas);
  return canvas;
}
