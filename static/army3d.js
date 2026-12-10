/* قاعدة سند ونور — LIVING 3D BASE
 * Forked from AI ARMY 3D (MIT). Every desk here reads real state: an agent with
 * no open task sits idle, and a desk whose model has no connection is drawn as
 * an empty seat that says so. Nothing on this floor is a placeholder animation.
 *
 * Original header: AI ARMY 3D — CINEMATIC LIVING MILITARY BASE
 * - 30 Tactical Desks with Live CanvasTexture Task Monitors
 * - Grand U-Shaped Supreme Commander HQ Desk
 * - 3D Break Corner / Coffee Lounge (idle soldiers walk over & sip coffee!)
 * - Strict Military Hierarchy: Specialists salute Leader; Leader NEVER salutes!
 * - 2 Illuminated Armory Weapon Racks + Rifles + Radar + Camera Presets
 */
(function () {
 let scene, camera, renderer, clock;
 let radarDish = null;
 let gridHelper = null;

 // Noor's rug, laid flat just above the floor so it never z-fights.
 new THREE.TextureLoader().load('static/textures/decor-rug.png', (t) => {
   if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
   t.anisotropy = 8;
   const rug = new THREE.Mesh(
     new THREE.PlaneGeometry(9.5, 4.8),
     new THREE.MeshStandardMaterial({ map: t, roughness: 0.95, metalness: 0.0, transparent: false })
   );
   rug.rotation.x = -Math.PI / 2;
   rug.position.set(0.5, 0.012, -4.6);
   rug.receiveShadow = true;
   scene.add(rug);
 }, undefined, () => {});
 let accentLight = null;
 let commanderScreenMesh = null;
 let soldierRigs = new Map();
 let deskSlots = []; // [{x, z, color, screenMeshes: []}]
 let breakSlots = []; // [{x, z}] inside the 3D Coffee Break Corner
 let labelsContainer = null;
 let emptyLabelSpots = [];
let isDragging = false, prevX = 0, camAngle = 0.14, camRadius = 10.2, camHeight = 5.1;
 let camTarget = new THREE.Vector3(2.6, 0.9, -4.6);
 let desiredCam = null; // { angle, radius, height, target }
 let autoOrbit = false;
 let dataPulses = [];
 let initialized = false;

 const SECTOR_COLORS = [0xf59e0b, 0x06b6d4, 0x22c55e, 0xa855f7];
 const UNIFORM_COLORS = [0x355e3b, 0x2b4560, 0x425638, 0x3b4958, 0x4f5d3a, 0x2e4053];

 function createMonitorTexture(title, status, hexColor, wiring) {
 const c = document.createElement('canvas');
 c.width = 256;
 c.height = 128;
 const ctx = c.getContext('2d');
 const col = '#' + (hexColor || 0x22c55e).toString(16).padStart(6, '0');
 const isWorking = status === 'working';
 // 'empty' used to mean "no key". A desk with a person at it is never an empty
 // seat, so the screen now follows the wiring state the card already shows.
 const needsKey = wiring === 'needs_key' || status === 'empty';
 const isEmpty = needsKey;

 ctx.fillStyle = isWorking ? '#051310' : '#0b0f17';
 ctx.fillRect(0, 0, 256, 128);
 ctx.strokeStyle = isWorking ? col : (isEmpty ? '#334155' : '#334155');
 ctx.lineWidth = 4;
 ctx.strokeRect(4, 4, 248, 120);

 ctx.fillStyle = isWorking ? col : '#64748b';
 ctx.font = 'bold 17px sans-serif';
 ctx.textAlign = 'right';
 ctx.fillText(isWorking ? '● شغال' : (needsKey ? '○ محتاج مفتاح' : '○ جاهز'), 242, 30);

 ctx.fillStyle = isWorking ? '#f8fafc' : '#94a3b8';
 ctx.font = 'bold 15px sans-serif';
 const label = (title || (isWorking ? 'بيشتغل دلوقتي' : 'مفيش تاسك')).slice(0, 26);
 ctx.fillText(label, 242, 62);

 if (isWorking) {
 ctx.fillStyle = 'rgba(255,255,255,0.12)';
 ctx.fillRect(14, 84, 228, 12);
 ctx.fillStyle = col;
 ctx.fillRect(14, 84, 165, 12);
 ctx.fillStyle = col;
 ctx.font = '12px sans-serif';
 ctx.fillText('> التاسك شغالة دلوقتي', 242, 114);
 } else {
 ctx.fillStyle = '#475569';
 ctx.font = '13px sans-serif';
 ctx.fillText(needsKey ? '> محتاج مفتاح' : '> مستني شغل', 242, 102);
 }
 ctx.textAlign = 'left';
 const tex = new THREE.CanvasTexture(c);
 tex.needsUpdate = true;
 return tex;
 }

 function createRifleMesh(accentColor) {
 const rifle = new THREE.Group();
 const gunMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.25 });
 const glowMat = new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.22 });

 const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.15, 8), gunMat);
 barrel.rotation.z = Math.PI / 2;
 rifle.add(barrel);
 const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.09), gunMat);
 receiver.position.set(-0.1, -0.02, 0);
 rifle.add(receiver);
 const stock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), gunMat);
 stock.position.set(-0.46, -0.04, 0);
 rifle.add(stock);
 const mag = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.24, 0.07), glowMat);
 mag.position.set(0.02, -0.16, 0);
 mag.rotation.z = 0.22;
 rifle.add(mag);
 const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.24, 8), glowMat);
 scope.rotation.z = Math.PI / 2;
 scope.position.set(-0.06, 0.1, 0);
 rifle.add(scope);
 return rifle;
 }

 function createTacticalDesk(x, z, accentColor) {
 const desk = new THREE.Group();
 desk.position.set(x, 0, z);

 const woodTop = new THREE.MeshStandardMaterial({ map: woodDeskTexture(), color: 0x9d7d5c, roughness: 0.6, metalness: 0.02, envMapIntensity: 0.45 });
 const metal = new THREE.MeshStandardMaterial({ color: 0x565b61, roughness: 0.4, metalness: 0.8, envMapIntensity: 0.5 });
 const darkPlastic = new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.7, metalness: 0.15 });

 const top = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.06, 0.9), woodTop);
 top.position.y = 0.75;
 top.castShadow = true; top.receiveShadow = true;
 desk.add(top);
 const lip = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.05, 0.05), woodTop);
 lip.position.set(0, 0.72, 0.46);
 desk.add(lip);

 [-0.82, 0.82].forEach(lx => {
 const a = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, 0.07), metal);
 a.position.set(lx, 0.36, -0.32); desk.add(a);
 const b = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.72, 0.07), metal);
 b.position.set(lx, 0.36, 0.32); desk.add(b);
 const foot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.03, 0.8), metal);
 foot.position.set(lx, 0.02, 0); desk.add(foot);
 });
 const bar = new THREE.Mesh(new THREE.BoxGeometry(1.62, 0.05, 0.05), metal);
 bar.position.set(0, 0.2, -0.32); desk.add(bar);
 const tray = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.07, 0.3), darkPlastic);
 tray.position.set(0, 0.66, -0.1); desk.add(tray);

 const screenMeshes = [];
 const defaultTex = createMonitorTexture('مفيش تاسك', 'idle', accentColor);
 const mBase = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.02, 0.18), darkPlastic);
 mBase.position.set(0, 0.79, -0.18); desk.add(mBase);
 const mArm = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.26, 0.05), metal);
 mArm.position.set(0, 0.92, -0.18); desk.add(mArm);
 const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.46, 0.03), darkPlastic);
 bezel.position.set(0, 1.12, -0.17); bezel.rotation.x = -0.06; desk.add(bezel);
 const face = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.42),
 new THREE.MeshBasicMaterial({ map: defaultTex, color: 0x8fa0b0 }));
 face.position.set(0, 0, 0.02);
 bezel.add(face);
 screenMeshes.push(face);

 const kb = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.02, 0.15), darkPlastic);
 kb.position.set(0, 0.79, 0.16); desk.add(kb);
 const mouse = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), darkPlastic);
 mouse.scale.set(1, 0.5, 1.5); mouse.position.set(0.32, 0.79, 0.16); desk.add(mouse);
 const paperMat = new THREE.MeshStandardMaterial({ color: 0xe8e3d6, roughness: 0.95 });
 [[-0.58, 0.12, -0.26], [-0.52, 0.03, 0.04]].forEach(([px, py, pz], i) => {
 const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.004, 0.2), paperMat);
 sheet.position.set(px, 0.784 + py, pz);
 sheet.rotation.y = i === 0 ? 0.18 : -0.24;
 desk.add(sheet);
 });
 const mugMat = new THREE.MeshStandardMaterial({ color: 0xd6cdbb, roughness: 0.35 });
 const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.1, 14), mugMat);
 cup.position.set(0.62, 0.83, -0.1); desk.add(cup);
 const handle = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.008, 8, 12), mugMat);
 handle.position.set(0.665, 0.83, -0.1); handle.rotation.y = Math.PI / 2; desk.add(handle);
 const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.14, 6), darkPlastic);
 pen.rotation.z = Math.PI / 2; pen.position.set(-0.2, 0.786, 0.3); desk.add(pen);

 const curve = new THREE.CatmullRomCurve3([
 new THREE.Vector3(0, 0.95, -0.22), new THREE.Vector3(0.06, 0.8, -0.3),
 new THREE.Vector3(-0.1, 0.7, -0.18), new THREE.Vector3(0.02, 0.66, -0.12)
 ]);
 desk.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 20, 0.012, 6, false), darkPlastic));

 const chair = new THREE.Group();
 chair.position.set(0, 0, 0.72);
 const seatMat = new THREE.MeshStandardMaterial({ color: 0x2c3037, roughness: 0.9 });
 const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.48), seatMat);
 seat.position.y = 0.46; chair.add(seat);
 const back = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.52, 0.06), seatMat);
 back.position.set(0, 0.75, 0.22); back.rotation.x = 0.12; chair.add(back);
 const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.36, 10), metal);
 post.position.y = 0.28; chair.add(post);
 for (let i = 0; i < 5; i++) {
 const a = (i / 5) * Math.PI * 2;
 const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.03, 0.05), metal);
 spoke.position.set(Math.cos(a) * 0.15, 0.08, Math.sin(a) * 0.15);
 spoke.rotation.y = -a; chair.add(spoke);
 const wheel = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), darkPlastic);
 wheel.position.set(Math.cos(a) * 0.29, 0.04, Math.sin(a) * 0.29); chair.add(wheel);
 }
 [-0.26, 0.26].forEach(ax => {
 const ar = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.34), darkPlastic);
 ar.position.set(ax, 0.62, 0.02); chair.add(ar);
 });
 desk.add(chair);

 addContactShadow(desk, 0, 0.2, 2.8, 2.0, 0.5);
 scene.add(desk);
 return screenMeshes;
 }

 function buildBreakCorner() {
 // Warm cozy 3D Coffee Break Corner on the right-front wing (x=15.5, z=10.5)
 const lounge = new THREE.Group();
 lounge.position.set(8.0, 0, 6.4);

 const floorMat = new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 1.0, envMapIntensity: 0.05 });
 const deck = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.12, 8.5), floorMat);
 deck.position.y = 0.06;
 lounge.add(deck);

 // Warm Amber Lounge Light
 const warmLight = new THREE.PointLight(0xffb74d, 0.22, 11);
 warmLight.position.set(0, 4.5, 0);
 lounge.add(warmLight);

 // Coffee Bar Counter + 3D Espresso Machine
 const barMat = new THREE.MeshStandardMaterial({ color: 0x2f2620, roughness: 0.8, metalness: 0.1 });
 const counter = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.05, 1.0), barMat);
 counter.position.set(0, 0.55, -3.2);
 lounge.add(counter);

 const espresso = new THREE.Mesh(
 new THREE.BoxGeometry(0.9, 0.7, 0.6),
 new THREE.MeshStandardMaterial({ color: 0xd4d4d8, metalness: 0.8, roughness: 0.2 })
 );
 espresso.position.set(-0.6, 1.4, -3.2);
 lounge.add(espresso);

 const coffeeLed = new THREE.Mesh(
 new THREE.BoxGeometry(0.25, 0.08, 0.06),
 new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.25 })
 );
 coffeeLed.position.set(-0.6, 1.55, -2.88);
 lounge.add(coffeeLed);

 // 2 Round Café Tables
 const tblMat = new THREE.MeshStandardMaterial({ color: 0x241d17, roughness: 0.95 });
 const mugBody = new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.35 });
 const mugHandle = new THREE.MeshStandardMaterial({ color: 0xd9d2c4, roughness: 0.4 });
 [[-1.8, 0.6], [1.8, 0.6]].forEach(([tx, tz]) => {
 const top = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.07, 22), tblMat);
 top.position.set(tx, 0.86, tz);
 top.castShadow = true;
 lounge.add(top);
 const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.2, 0.84, 10), barMat);
 leg.position.set(tx, 0.42, tz);
 lounge.add(leg);
 // one mug per table, small enough to read as a mug and not a saucer
 const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.12, 14), mugBody);
 cup.position.set(tx + 0.22, 0.955, tz + 0.1);
 lounge.add(cup);
 const handle = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.012, 8, 12), mugHandle);
 handle.position.set(tx + 0.3, 0.955, tz + 0.1);
 handle.rotation.y = Math.PI / 2;
 lounge.add(handle);
 });

 scene.add(lounge);

 // 10 standing/lounging coffee spots inside Break Corner
 breakSlots = [
 { x: 13.7, z: 9.8 }, { x: 15.5, z: 9.2 }, { x: 17.3, z: 9.8 },
 { x: 13.5, z: 12.2 }, { x: 15.5, z: 12.2 }, { x: 17.5, z: 12.2 },
 { x: 12.5, z: 11.0 }, { x: 18.2, z: 11.0 }, { x: 14.5, z: 8.4 }, { x: 16.5, z: 8.4 }
 ];
 }

 function createArmoryRack(x, z, rotY) {
 const armory = new THREE.Group();
 armory.position.set(x, 0, z);
 armory.rotation.y = rotY;
 const frameMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.65, roughness: 0.35 });
 const back = new THREE.Mesh(new THREE.BoxGeometry(5.6, 2.8, 0.25), frameMat);
 back.position.y = 1.4;
 armory.add(back);
 const header = new THREE.Mesh(
 new THREE.BoxGeometry(5.6, 0.18, 0.35),
 new THREE.MeshStandardMaterial({ color: 0x4a3b2b, emissive: 0x000000, roughness: 0.9 })
 );
 header.position.y = 2.85;
 armory.add(header);
 for (let i = 0; i < 6; i++) {
 const r = createRifleMesh(0x8a8f98);
 r.scale.setScalar(1.35);
 r.position.set(-2.2 + i * 0.88, 1.45, 0.28);
 r.rotation.z = Math.PI / 2;
 armory.add(r);
 }
 const crateMat = new THREE.MeshStandardMaterial({ color: 0x2f2a22, roughness: 0.9, metalness: 0.05 });
 [[-3.6, 0.4, 0.4], [-3.6, 1.2, 0.4], [3.6, 0.4, 0.4]].forEach(([cx, cy, cz]) => {
 const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.78, 0.8), crateMat);
 crate.position.set(cx, cy, cz);
 armory.add(crate);
 });
 scene.add(armory);
 }


// Office clutter. A room reads as used when the gaps hold working objects, so
// this fills the wall runs and the corners with the things an office actually
// accumulates: shelving behind each pod, filing cabinets, a printer, a water
// cooler, a coat rack, bins and a few boxes on the floor.
// Wall furniture: the back wall ran blank from the window head to the ceiling
// and read as a hall. A clock, two framed notices and a whiteboard give the
// eye something at working height without turning the wall into decoration.
function buildWallFurniture() {
 const z = -12.56;   // just in front of the back wall
 const frameMat = new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.6, metalness: 0.2 });
 const paperMat = new THREE.MeshStandardMaterial({ color: 0xe9e3d6, roughness: 0.9 });
 const boardMat = new THREE.MeshStandardMaterial({ color: 0xf2f4f5, roughness: 0.35, envMapIntensity: 0.35 });
 const inkMat = new THREE.MeshStandardMaterial({ color: 0x2f6f9e, roughness: 0.9 });

 const panel = (w, h, x, y, mat, depth) => {
 const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, depth || 0.04), mat);
 m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m;
 };

 // Clock.
 const clockRim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 24), frameMat);
 clockRim.rotation.x = Math.PI / 2; clockRim.position.set(0.2, 4.6, z); scene.add(clockRim);
 const clockFace = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24), paperMat);
 clockFace.position.set(0.2, 4.6, z + 0.03); scene.add(clockFace);
 [[0.0, 0.26, 0.02, 0.52], [0.15, -0.1, 0.02, 0.36]].forEach(([hx, hy, hw, hh]) => {
 const hand = new THREE.Mesh(new THREE.BoxGeometry(hw, hh, 0.01), frameMat);
 hand.position.set(0.2 + hx, 4.6 + hy, z + 0.05); scene.add(hand);
 });

 // Two framed notices.
 [[-0.6, 3.0, 1.0, 0.72], [5.4, 2.9, 0.86, 1.12]].forEach(([nx, ny, nw, nh]) => {
 panel(nw + 0.08, nh + 0.08, nx, ny, frameMat);
 panel(nw, nh, nx, ny, paperMat, 0.03);
 // a few lines of print on each
 for (let i = 0; i < 4; i++) {
 const line = new THREE.Mesh(new THREE.BoxGeometry(nw * 0.62, 0.03, 0.01), inkMat);
 line.position.set(nx - nw * 0.12, ny + nh * 0.26 - i * 0.13, z + 0.035); scene.add(line);
 }
 });

 // Whiteboard, right of the window at working height.
 panel(2.4, 1.3, 3.8, 2.5, frameMat);
 panel(2.28, 1.18, 3.8, 2.5, boardMat, 0.03);
 [[3.8, 2.75, 1.3, 0.02], [3.4, 2.4, 0.7, 0.015], [4.1, 2.15, 0.9, 0.015]].forEach(([lx, ly, lw, lh]) => {
 const mark = new THREE.Mesh(new THREE.BoxGeometry(lw, lh, 0.01), inkMat);
 mark.position.set(lx, ly, z + 0.035); scene.add(mark);
 });
 const tray = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.05, 0.1), frameMat);
 tray.position.set(3.8, 1.82, z + 0.06); scene.add(tray);

 // Blinds on the glazing: fourteen slats, half dropped.
 const slatMat = new THREE.MeshStandardMaterial({ color: 0xdfd8c8, roughness: 0.85, side: THREE.DoubleSide });
 for (let i = 0; i < 14; i++) {
 const slat = new THREE.Mesh(new THREE.BoxGeometry(7.9, 0.07, 0.02), slatMat);
 slat.position.set(-7.0, 4.32 - i * 0.16, -12.5);
 scene.add(slat);
 }
 const headrail = new THREE.Mesh(new THREE.BoxGeometry(8.0, 0.1, 0.1), frameMat);
 headrail.position.set(-7.0, 4.42, -12.5); scene.add(headrail);

 // Noticeboard with pinned papers, mid wall where people walk past it.
 const nbFrame = new THREE.Mesh(new THREE.BoxGeometry(2.3, 1.35, 0.05), frameMat);
 nbFrame.position.set(6.6, 2.5, z + 0.05); scene.add(nbFrame);
 const nbCork = new THREE.Mesh(new THREE.BoxGeometry(2.18, 1.23, 0.03),
 new THREE.MeshStandardMaterial({ color: 0x9c7c53, roughness: 0.95 }));
 nbCork.position.set(6.6, 2.5, z + 0.07); scene.add(nbCork);
 [[5.9, 2.85, 0.42, 0.55, 0.06], [6.5, 2.72, 0.5, 0.36, -0.08], [7.15, 2.9, 0.36, 0.46, 0.12],
  [6.05, 2.2, 0.5, 0.34, -0.05], [6.8, 2.15, 0.44, 0.4, 0.09], [7.35, 2.28, 0.3, 0.42, -0.11]].forEach(([nx, ny, nw, nh, rot]) => {
 const paper = new THREE.Mesh(new THREE.BoxGeometry(nw, nh, 0.01), paperMat);
 paper.position.set(nx, ny, z + 0.1); paper.rotation.z = rot; scene.add(paper);
 });

 // Air conditioner above the whiteboard end of the wall.
 const ac = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.34, 0.3), new THREE.MeshStandardMaterial({ color: 0xe6e4de, roughness: 0.6 }));
 ac.position.set(9.6, 4.1, z + 0.15); ac.castShadow = true; scene.add(ac);
 const acVent = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.05, 0.06), frameMat);
 acVent.position.set(9.6, 3.96, z + 0.28); scene.add(acVent);

 // Cable trunking: one run at 2.35 m with a drop to the dais.
 const trunk = new THREE.Mesh(new THREE.BoxGeometry(17.5, 0.13, 0.12), new THREE.MeshStandardMaterial({ color: 0xcfcabd, roughness: 0.8 }));
 trunk.position.set(4.6, 2.35, z + 0.06); scene.add(trunk);
 const drop = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.3, 0.12), trunk.material);
 drop.position.set(12.9, 1.2, z + 0.06); scene.add(drop);

 // Wall-mounted status screen, near the dais side.
 const statusFrame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.92, 0.06), frameMat);
 statusFrame.position.set(1.4, 3.15, z + 0.05); scene.add(statusFrame);
 const statusScreen = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.82),
 new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x1e3a5f, emissiveIntensity: 0.45 }));
 statusScreen.position.set(1.4, 3.15, z + 0.09); scene.add(statusScreen);

 // Fire extinguisher by the right end of the wall.
 const ext = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.5, 12),
 new THREE.MeshStandardMaterial({ color: 0x9e2b25, roughness: 0.5, metalness: 0.2 }));
 ext.position.set(13.4, 0.55, z + 0.16); ext.castShadow = true; scene.add(ext);
 const extTop = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 8), frameMat);
 extTop.position.set(13.4, 0.86, z + 0.16); scene.add(extTop);

 // Coat hook rail near the entrance end.
 const rail = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.06, 0.05), frameMat);
 rail.position.set(11.9, 1.72, z + 0.05); scene.add(rail);
 for (let i = 0; i < 5; i++) {
 const hook = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.09, 0.08), frameMat);
 hook.position.set(11.45 + i * 0.22, 1.66, z + 0.09); scene.add(hook);
 }
}

function buildOfficeClutter() {
 const g = new THREE.Group();
 const wood = new THREE.MeshStandardMaterial({ color: 0x8a6a48, roughness: 0.75, envMapIntensity: 0.25 });
 const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.45, metalness: 0.6, envMapIntensity: 0.4 });
 const plastic = new THREE.MeshStandardMaterial({ color: 0x2b2f34, roughness: 0.7, envMapIntensity: 0.25 });
 const card = new THREE.MeshStandardMaterial({ color: 0xb9a98a, roughness: 0.9, envMapIntensity: 0.15 });
 const blue = new THREE.MeshStandardMaterial({ color: 0x2f6f9e, roughness: 0.5, metalness: 0.2, envMapIntensity: 0.35 });

 const box = (w, h, d, x, y, z, mat) => {
 const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
 m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m;
 };

 // Shelving unit behind each pod, against the back run of floor.
 [-3.6, 3.6].forEach((sx) => {
 box(2.4, 0.06, 0.45, sx, 0.62, -7.4, wood);
 box(2.4, 0.06, 0.45, sx, 1.16, -7.4, wood);
 box(2.4, 0.06, 0.45, sx, 1.7, -7.4, wood);
 [-1.2, 1.2].forEach((ox) => box(0.06, 1.76, 0.45, sx + ox, 0.88, -7.4, wood));
 // a few binders and boxes on the shelves
 for (let i = 0; i < 5; i++) {
 box(0.16, 0.3, 0.3, sx - 0.9 + i * 0.34, 0.81, -7.4, i % 2 ? card : blue);
 }
 box(0.5, 0.34, 0.34, sx + 0.55, 1.35, -7.4, card);
 });

 // Filing cabinets along the left wall.
 [-6.2, -4.9, -3.6].forEach((cz) => {
 box(0.62, 1.3, 0.5, -7.6, 0.65, cz, steel);
 box(0.5, 0.05, 0.02, -7.28, 1.05, cz, plastic);
 box(0.5, 0.05, 0.02, -7.28, 0.75, cz, plastic);
 });

 // Printer on a low cabinet, right wall.
 box(0.7, 0.7, 0.55, 7.5, 0.35, -4.2, steel);
 box(0.62, 0.3, 0.5, 7.5, 0.86, -4.2, plastic);
 box(0.4, 0.04, 0.3, 7.5, 1.03, -4.2, card);

 // Water cooler in the far right corner.
 box(0.4, 1.0, 0.4, 7.4, 0.5, -7.6, steel);
 box(0.34, 0.45, 0.34, 7.4, 1.22, -7.6, blue);

 // Coat rack near the entrance side.
 box(0.06, 1.8, 0.06, 5.9, 0.9, 2.6, plastic);
 box(0.7, 0.05, 0.05, 5.9, 1.72, 2.6, plastic);
 [[-0.22, 0.03], [0.18, -0.04]].forEach(([ox, oz]) => box(0.3, 0.75, 0.12, 5.9 + ox, 1.35, 2.6 + oz, card));

 // Bins beside each pod, boxes stacked in the corner.
 [[-1.5, -6.3], [1.5, -6.3], [-5.2, -2.0], [5.2, -2.0]].forEach(([bx, bz]) => {
 const bin = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.15, 0.5, 12), plastic);
 bin.position.set(bx, 0.25, bz); bin.castShadow = true; bin.receiveShadow = true; g.add(bin);
 });
 box(0.6, 0.4, 0.5, -6.6, 0.2, -8.2, card);
 box(0.5, 0.35, 0.45, -6.6, 0.58, -8.2, card);
 box(0.55, 0.4, 0.5, -5.9, 0.2, -8.3, card);

 // Cables: a thin run from each pod to the wall, so the floor is not swept clean.
 [[-3.0, -7.4], [3.0, -7.4]].forEach(([cxx, cz2]) => {
 const run = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.02, 2.2), plastic);
 run.position.set(cxx, 0.015, cz2 + 1.1); g.add(run);
 });

 scene.add(g);
}

 function buildGrandCommanderHQ() {
 // The commander's desk sits on a low platform: a desk, a chair, a screen and
 // a shelf behind it. Nothing here should read as furniture you sleep in.
 const hq = new THREE.Group();
 hq.position.set(0, 0, -10.6);

 const deckMat = new THREE.MeshStandardMaterial({ color: 0x2f2a26, roughness: 0.7, metalness: 0.1, envMapIntensity: 0.25 });
 const woodMat = new THREE.MeshStandardMaterial({ color: 0x6d4f34, roughness: 0.55, metalness: 0.05, envMapIntensity: 0.35 });
 const steelMat = new THREE.MeshStandardMaterial({ color: 0x4a4f55, roughness: 0.4, metalness: 0.75, envMapIntensity: 0.45 });
 const darkMat = new THREE.MeshStandardMaterial({ color: 0x1b1f24, roughness: 0.6, metalness: 0.3, envMapIntensity: 0.3 });

 // Low platform, one shallow step at the front.
 const deck = new THREE.Mesh(new THREE.BoxGeometry(6.4, 0.26, 3.6), deckMat);
 deck.position.y = 0.13; deck.castShadow = true; deck.receiveShadow = true; hq.add(deck);
 const step = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.13, 0.7), deckMat);
 step.position.set(0, 0.065, 2.05); step.castShadow = true; step.receiveShadow = true; hq.add(step);

 // Desk: wood top, steel legs, 3 m wide.
 const top = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.07, 0.9), woodMat);
 top.position.set(0, 1.0, 0.2); top.castShadow = true; top.receiveShadow = true; hq.add(top);
 [[-1.4, -0.35], [1.4, -0.35], [-1.4, 0.75], [1.4, 0.75]].forEach(([lx, lz]) => {
 const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.87, 0.07), steelMat);
 leg.position.set(lx, 0.565, lz); leg.castShadow = true; hq.add(leg);
 });
 const modesty = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.5, 0.05), woodMat);
 modesty.position.set(0, 0.78, 0.72); hq.add(modesty);

 // One screen on the desk, plus keyboard and a mug.
 commanderScreenMesh = new THREE.Mesh(
 new THREE.PlaneGeometry(1.15, 0.66),
 new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x1e293b, emissiveIntensity: 0.5 })
 );
 commanderScreenMesh.position.set(0, 1.55, -0.05);
 hq.add(commanderScreenMesh);
 const bezel = new THREE.Mesh(new THREE.BoxGeometry(1.22, 0.73, 0.05), darkMat);
 bezel.position.set(0, 1.55, -0.08); bezel.castShadow = true; hq.add(bezel);
 const stand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.26, 0.1), steelMat);
 stand.position.set(0, 1.16, -0.06); hq.add(stand);
 const foot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.03, 0.22), steelMat);
 foot.position.set(0, 1.045, -0.02); hq.add(foot);
 const keys = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.03, 0.17), darkMat);
 keys.position.set(0, 1.05, 0.32); hq.add(keys);
 const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.11, 12), new THREE.MeshStandardMaterial({ color: 0xe8e2d6, roughness: 0.6 }));
 mug.position.set(0.72, 1.09, 0.28); mug.castShadow = true; hq.add(mug);

 // Office chair behind the desk.
 const seat = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.09, 0.52), darkMat);
 seat.position.set(0, 0.62, 0.95); seat.castShadow = true; hq.add(seat);
 const backRest = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.62, 0.08), darkMat);
 backRest.position.set(0, 0.96, 1.2); backRest.castShadow = true; hq.add(backRest);
 const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.4, 10), steelMat);
 post.position.set(0, 0.4, 0.95); hq.add(post);
 const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 16), steelMat);
 base.position.set(0, 0.2, 0.95); hq.add(base);

 // Shelf behind the desk, against the back wall.
 const shelfW = 2.6;
 [0.9, 1.5, 2.1].forEach((sy) => {
 const shelf = new THREE.Mesh(new THREE.BoxGeometry(shelfW, 0.05, 0.36), woodMat);
 shelf.position.set(0, sy, -1.35); shelf.castShadow = true; shelf.receiveShadow = true; hq.add(shelf);
 });
 [-shelfW / 2, shelfW / 2].forEach((sx) => {
 const side = new THREE.Mesh(new THREE.BoxGeometry(0.05, 1.45, 0.36), woodMat);
 side.position.set(sx, 1.6, -1.35); side.castShadow = true; hq.add(side);
 });
 [[-0.8, 0], [-0.45, 1], [-0.1, 0], [0.5, 1]].forEach(([ox, i]) => {
 const folder = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.26, 0.24), new THREE.MeshStandardMaterial({ color: i ? 0xb9a98a : 0x2f6f9e, roughness: 0.85 }));
 folder.position.set(ox, i ? 2.26 : 1.66, -1.35); folder.castShadow = true; hq.add(folder);
 });

 scene.add(hq);
 }


 // ---- room dressing: one rug, two plants, two lamps, one shelf ----------
 // Scenery only. Nothing here encodes agent state, so a decorated room still
 // shows exactly which desk is empty.
 function buildDecor() {
 const woodMat = new THREE.MeshStandardMaterial({ color: 0x5b3a26, roughness: 0.72, metalness: 0.08 });
 const darkWood = new THREE.MeshStandardMaterial({ color: 0x33200f, roughness: 0.82 });
 const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f7d4f, roughness: 0.8 });
 const leafDark = new THREE.MeshStandardMaterial({ color: 0x24613c, roughness: 0.85 });
 const potMat = new THREE.MeshStandardMaterial({ color: 0x8a4b2a, roughness: 0.72 });
 const shadeMat = new THREE.MeshStandardMaterial({ color: 0xd9c4a0, emissive: 0xffb45a, emissiveIntensity: 0.35, roughness: 0.7, side: THREE.DoubleSide });

 // Rug: a woven border with a darker field inside, sized to the desk block.
 // No painted mats: the wood floor carries the room on its own now that it
 // has real grain and light on it.
 // Low dividers with a hedge, so the floor reads as a floor plan.
 [[-11.2, 1.5], [11.2, 1.5]].forEach(([dx, dz]) => {
 const wall = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.95, 9.0),
 new THREE.MeshStandardMaterial({ color: 0x282420, roughness: 1.0 }));
 wall.position.set(dx, 0.475, dz);
 wall.castShadow = true; wall.receiveShadow = true;
 scene.add(wall);
 const hedge = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 9.0),
 new THREE.MeshStandardMaterial({ color: 0x35402f, roughness: 1.0 }));
 hedge.position.set(dx, 1.09, dz);
 scene.add(hedge);
 });

 // No rug. A flat colour panel on a lit floor picks up the environment and
 // turns into a pale slab; the wood floor is the floor.
 // Two plants, silhouette first: narrow pot, visible trunk, irregular clumps.
 [].forEach(([px, pz, sc]) => {   // cartoon plants removed: wrong art style
 const plant = new THREE.Group();
 const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.27, 0.55, 14), potMat);
 pot.position.y = 0.275;
 pot.castShadow = true; pot.receiveShadow = true;
 plant.add(pot);
 const soil = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.06, 14), darkWood);
 soil.position.y = 0.55;
 plant.add(soil);
 const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 1.3, 8), darkWood);
 trunk.position.y = 1.2;
 trunk.castShadow = true;
 plant.add(trunk);
 // Foliage: a few stems, each ending in a cluster of small spheres, which
 // reads as a plant at this camera distance far better than one big block.
 const clusters = [
 [0.0, 2.05, 0.0, 0.30, 7], [0.42, 1.78, 0.18, 0.24, 6], [-0.38, 1.70, -0.14, 0.22, 6],
 [0.10, 1.50, -0.32, 0.19, 5], [-0.16, 1.52, 0.30, 0.18, 5],
 ];
 clusters.forEach(([cx, cy, cz, cr, n], ci) => {
 const mat = ci % 2 === 0 ? leafMat : leafDark;
 for (let i = 0; i < n; i++) {
 const a = (i / n) * Math.PI * 2 + ci;
 const rr = cr * (0.55 + 0.45 * Math.random());
 const leaf = new THREE.Mesh(new THREE.SphereGeometry(rr, 10, 8), mat);
 leaf.position.set(cx + Math.cos(a) * cr * 0.75, cy + (Math.random() - 0.5) * cr * 0.7, cz + Math.sin(a) * cr * 0.75);
 leaf.scale.y = 0.78;
 leaf.castShadow = true;
 plant.add(leaf);
 }
 });
 plant.position.set(px, 0, pz);
 plant.scale.setScalar(sc);
 scene.add(plant);
 });

 // Two lamps whose light actually lands: a visible warm pool on the floor.
 [].forEach(([lx, lz]) => {   // corner floor lamps removed: their shades read as floating discs
 const lamp = new THREE.Group();
 const base = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.34, 0.09, 14), darkWood);
 base.position.y = 0.045;
 base.castShadow = true;
 lamp.add(base);
 const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 3.1, 10), darkWood);
 pole.position.y = 1.5;
 pole.castShadow = true;
 lamp.add(pole);
 const shade = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.56, 20, 1, true), shadeMat);
 shade.position.y = 3.04;
 shade.rotation.x = Math.PI;
 lamp.add(shade);
 const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.13, 14, 10),
 new THREE.MeshBasicMaterial({ color: 0xffe6b8 }));
 bulb.position.y = 2.8;
 lamp.add(bulb);
 const glow = new THREE.PointLight(0xffc078, 2.4, 17, 1.4);
 glow.position.y = 2.8;
 lamp.add(glow);
 // Light pool: three rings of decreasing opacity so the edge fades out
 // instead of stopping like a spotlight.
 const pool = new THREE.Group();
 [[3.8, 0.05], [2.7, 0.07], [1.7, 0.09]].forEach(([r, o]) => {
 const ring = new THREE.Mesh(new THREE.CircleGeometry(r, 40),
 new THREE.MeshBasicMaterial({ color: 0xffc078, transparent: true, opacity: o, depthWrite: false }));
 ring.rotation.x = -Math.PI / 2;
 ring.position.y = 0.005;
 pool.add(ring);
 });
 pool.position.y = 0.06;
 pool.rotation.x = -Math.PI / 2;
 pool.position.y = 0.07;
 lamp.add(pool);
 lamp.position.set(lx, 0, lz);
 scene.add(lamp);
 });

 // One shelf on the back wall, out of the sightline to the desks.
 const shelf = new THREE.Group();
 const shelfBack = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.1, 0.28), darkWood);
 shelfBack.position.y = 1.05;
 shelfBack.castShadow = true; shelfBack.receiveShadow = true;
 shelf.add(shelfBack);
 [0.5, 1.05, 1.6].forEach(hy => {
 const board = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.07, 0.46), woodMat);
 board.position.set(0, hy, 0.1);
 board.castShadow = true;
 shelf.add(board);
 });
 [[-1.1, 0.6, 0x22c55e], [-0.5, 1.16, 0xf59e0b], [0.6, 0.6, 0x38bdf8], [1.0, 1.16, 0x94a3b8]].forEach(([bx, by, col]) => {
 const book = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.36, 0.26),
 new THREE.MeshStandardMaterial({ color: col, roughness: 0.6 }));
 book.position.set(bx, by, 0.14);
 book.castShadow = true;
 shelf.add(book);
 });
 shelf.position.set(-6.2, 0, -12.3);
 scene.add(shelf);
 }


 // ---- realism helpers: procedural textures, no external assets ----------
 function _tex(w, h, draw, rx, ry) {
 const c = document.createElement('canvas');
 c.width = w; c.height = h;
 draw(c.getContext('2d'), w, h);
 const t = new THREE.CanvasTexture(c);
 t.wrapS = t.wrapT = THREE.RepeatWrapping;
 t.repeat.set(rx || 1, ry || 1);
 t.anisotropy = 8;
 if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
 return t;
 }

 function woodFloorTexture() {
 return _tex(1024, 1024, (g, w, h) => {
 g.fillStyle = '#6d4f38'; g.fillRect(0, 0, w, h);
 const plankH = h / 8;
 for (let i = 0; i < 8; i++) {
 const y = i * plankH;
 const tone = 0.86 + Math.random() * 0.22;
 g.fillStyle = `rgb(${Math.round(109 * tone)},${Math.round(79 * tone)},${Math.round(56 * tone)})`;
 g.fillRect(0, y, w, plankH - 2);
 // grain
 for (let k = 0; k < 90; k++) {
 g.strokeStyle = `rgba(${40 + Math.random() * 40},${28 + Math.random() * 26},${18 + Math.random() * 18},0.16)`;
 g.lineWidth = 0.6 + Math.random() * 1.4;
 g.beginPath();
 const gy = y + Math.random() * plankH;
 g.moveTo(0, gy);
 for (let x = 0; x <= w; x += 64) g.lineTo(x, gy + Math.sin(x * 0.01 + i) * 2 + (Math.random() - 0.5) * 2);
 g.stroke();
 }
 // plank seam
 g.fillStyle = 'rgba(24,16,11,0.55)'; g.fillRect(0, y + plankH - 2, w, 2);
 // end joints
 const joints = 2 + (i % 2);
 for (let j = 0; j < joints; j++) {
 g.fillStyle = 'rgba(24,16,11,0.4)';
 g.fillRect((j + 0.3) * (w / joints) + (i * 37) % 90, y, 2, plankH);
 }
 }
 }, 4, 4);
 }

 function woodDeskTexture() {
 return _tex(512, 256, (g, w, h) => {
 g.fillStyle = '#5b3f2b'; g.fillRect(0, 0, w, h);
 for (let k = 0; k < 120; k++) {
 g.strokeStyle = `rgba(${30 + Math.random() * 40},${20 + Math.random() * 26},${12 + Math.random() * 16},0.22)`;
 g.lineWidth = 0.5 + Math.random() * 1.6;
 g.beginPath();
 const gy = Math.random() * h;
 g.moveTo(0, gy);
 for (let x = 0; x <= w; x += 32) g.lineTo(x, gy + Math.sin(x * 0.02 + k) * 1.6);
 g.stroke();
 }
 }, 1, 1);
 }

 function plasterTexture() {
 return _tex(512, 512, (g, w, h) => {
 g.fillStyle = '#9a9086'; g.fillRect(0, 0, w, h);
 for (let i = 0; i < 9000; i++) {
 const a = Math.random() * 0.06;
 g.fillStyle = Math.random() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
 g.fillRect(Math.random() * w, Math.random() * h, 2, 2);
 }
 }, 3, 2);
 }

 function skyTexture() {
 return _tex(256, 256, (g, w, h) => {
 const grd = g.createLinearGradient(0, 0, 0, h);
 grd.addColorStop(0, '#cfe3f2');
 grd.addColorStop(0.55, '#eaf2f8');
 grd.addColorStop(1, '#f6efe4');
 g.fillStyle = grd; g.fillRect(0, 0, w, h);
 }, 1, 1);
 }

 function softShadowTexture() {
 return _tex(256, 256, (g, w, h) => {
 const grd = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
 grd.addColorStop(0, 'rgba(0,0,0,0.55)');
 grd.addColorStop(0.55, 'rgba(0,0,0,0.22)');
 grd.addColorStop(1, 'rgba(0,0,0,0)');
 g.fillStyle = grd; g.fillRect(0, 0, w, h);
 }, 1, 1);
 }

 let SHADOW_TEX = null;
 function addContactShadow(parent, x, z, sx, sz, opacity) {
 if (!SHADOW_TEX) SHADOW_TEX = softShadowTexture();
 const m = new THREE.Mesh(
 new THREE.PlaneGeometry(sx, sz),
 new THREE.MeshBasicMaterial({ map: SHADOW_TEX, transparent: true, opacity: opacity === undefined ? 0.75 : opacity, depthWrite: false })
 );
 m.rotation.x = -Math.PI / 2;
 m.position.set(x, 0.02, z);
 parent.add(m);
 return m;
 }

 function buildEnvironmentMap() {
 const envScene = new THREE.Scene();
 const sky = new THREE.Mesh(
 new THREE.SphereGeometry(60, 24, 16),
 new THREE.MeshBasicMaterial({ map: skyTexture(), side: THREE.BackSide })
 );
 envScene.add(sky);
 const win = new THREE.Mesh(new THREE.PlaneGeometry(34, 20), new THREE.MeshBasicMaterial({ color: 0xfff4e2 }));
 win.position.set(-16, 10, -34);
 win.lookAt(0, 1, 0);
 envScene.add(win);
 const floorBounce = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshBasicMaterial({ color: 0x6b4f38 }));
 floorBounce.rotation.x = -Math.PI / 2;
 floorBounce.position.y = -8;
 envScene.add(floorBounce);
 const pmrem = new THREE.PMREMGenerator(renderer);
 const rt = pmrem.fromScene(envScene, 0.04);
 pmrem.dispose();
 return rt.texture;
 }

 function buildBaseEnvironment() {
 const floor = new THREE.Mesh(
 new THREE.BoxGeometry(30, 0.4, 28),
 new THREE.MeshStandardMaterial({
 map: woodFloorTexture(), color: 0x8a745c, roughness: 0.55, metalness: 0.0, envMapIntensity: 0.35
 })
 );
 floor.position.y = -0.2;
 floor.receiveShadow = true;
 scene.add(floor);

 // No grid. A grid floor reads as a game board; a matte floor reads as a room.
 gridHelper = null;

 const wallNormal = new THREE.TextureLoader().load('static/textures/decor-wall-n.jpg');
 const wallRough = new THREE.TextureLoader().load('static/textures/decor-wall-r.jpg');
 [wallNormal, wallRough].forEach((t) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 3); });
 const wallMat = new THREE.MeshStandardMaterial({ map: plasterTexture(), color: 0x9b9186, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide, normalMap: wallNormal, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: wallRough });

 // Noor's painted textures: swap in once decoded, keep the procedural ones as
 // the immediate fallback so the room never flashes empty.
 const swapTex = (mat, url, rx, ry, tint) => {
   new THREE.TextureLoader().load(url, (t) => {
     t.wrapS = t.wrapT = THREE.RepeatWrapping;
     t.repeat.set(rx, ry);
     t.anisotropy = 8;
     if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
     mat.map = t;
     if (tint) mat.color.set(tint);
     mat.needsUpdate = true;
   }, undefined, () => {});
 };
 swapTex(floor.material, 'static/textures/decor-floor.png', 7, 6, 0xb9a58c);
 swapTex(wallMat, 'static/textures/decor-wall.png', 6, 2, 0xd8cfc2);

 // Back wall built around a real window opening (x -11..-3, y 1.2..4.4).
 const WALL_Z = -12.9;
 const winL = -11, winR = -3, winB = 1.2, winT = 4.4;
 const addWall = (w, h, d, x, y, z) => {
 const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
 m.position.set(x, y, z);
 m.receiveShadow = true;
 scene.add(m);
 return m;
 };
 addWall(winL + 14, 13, 0.6, (winL - 14) / 2, 6.5, WALL_Z);           // left of window
 addWall(14 - winR, 13, 0.6, (winR + 14) / 2, 6.5, WALL_Z);           // right of window
 addWall(winR - winL, winB, 0.6, (winL + winR) / 2, winB / 2, WALL_Z);  // under the sill
 addWall(winR - winL, 13 - winT, 0.6, (winL + winR) / 2, (winT + 13) / 2, WALL_Z); // above
 const ceilMat = new THREE.MeshStandardMaterial({ color: 0xcfc7ba, roughness: 0.95, metalness: 0.0, side: THREE.DoubleSide });
 const ceiling = new THREE.Mesh(new THREE.BoxGeometry(70, 0.3, 70), ceilMat);
 ceiling.position.set(0, 13, -6.0);
 ceiling.receiveShadow = true;
 scene.add(ceiling);
 // Window frame and the daylight behind it.
 const frameMat = new THREE.MeshStandardMaterial({ color: 0x3a3128, roughness: 0.7 });
 [[winL, winT], [winR, winT], [winL, winB], [winR, winB]].forEach(([fx, fy]) => {});
 const frameT = 0.12;
 const mkFrame = (w, h, x, y) => {
 const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.16), frameMat);
 m.position.set(x, y, WALL_Z + 0.32);
 scene.add(m);
 };
 mkFrame(winR - winL + frameT * 2, frameT, (winL + winR) / 2, winT);
 mkFrame(winR - winL + frameT * 2, frameT, (winL + winR) / 2, winB);
 mkFrame(frameT, winT - winB, winL, (winT + winB) / 2);
 mkFrame(frameT, winT - winB, winR, (winT + winB) / 2);
 mkFrame(frameT * 0.8, winT - winB, (winL + winR) / 2, (winT + winB) / 2);
 const sky = new THREE.Mesh(new THREE.PlaneGeometry(winR - winL + 2, winT - winB + 2),
 new THREE.MeshBasicMaterial({ map: skyTexture() }));
 sky.position.set((winL + winR) / 2, (winT + winB) / 2, WALL_Z - 1.4);
 scene.add(sky);
 const glass = new THREE.Mesh(new THREE.PlaneGeometry(winR - winL, winT - winB),
 new THREE.MeshBasicMaterial({ color: 0xdceaf6, transparent: true, opacity: 0.12 }));
 glass.position.set((winL + winR) / 2, (winT + winB) / 2, WALL_Z + 0.36);
 scene.add(glass);
 const sill = new THREE.Mesh(new THREE.BoxGeometry(winR - winL + 0.5, 0.12, 0.7), frameMat);
 sill.position.set((winL + winR) / 2, winB, WALL_Z + 0.5);
 sill.castShadow = true;
 scene.add(sill);
 // The sun does the lighting; a painted patch on the floor just washed the
 // room out, so there is none.
 [-13.9, 13.9].forEach(wx => {
 const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 13, 26), wallMat);
 sideWall.position.set(wx, 6.5, 0);
 sideWall.receiveShadow = true;
 scene.add(sideWall);
 });


// Reception corner, built to Noor's spec: two seats, one low work table, a rug
// that marks the zone, a lamp in the corner behind the sofa and a tall plant
// opposite. Office reception, not a lobby: bright, small, nothing that invites
// a long sit. Her fabric, rug and poster art are used as material maps.
function buildReception() {
  const loader = new THREE.TextureLoader();
  const tex = (f, rep) => {
    const t = loader.load('static/textures/' + f);
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    t.colorSpace = THREE.SRGBColorSpace;
    if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
    return t;
  };

  // Rug: quiet olive, a shade darker than the office floor, sized to the zone.
  const rug = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 3.4),
    new THREE.MeshStandardMaterial({ map: tex('rug-square.jpg'), color: 0xc6c29c, roughness: 0.99, envMapIntensity: 0.12 }));
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(-2.1, 0.014, 0.9);
  rug.receiveShadow = true;
  scene.add(rug);

  const teal = new THREE.MeshStandardMaterial({ map: tex('fabric-teal.jpg'), roughness: 1.0, envMapIntensity: 0.15, emissive: 0x24322f, emissiveIntensity: 0.5 });
  const terra = new THREE.MeshStandardMaterial({ map: tex('fabric-terracotta.jpg'), roughness: 1.0, envMapIntensity: 0.15 });
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5636, roughness: 0.8, envMapIntensity: 0.2 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x2e2b27, roughness: 0.6, metalness: 0.4, envMapIntensity: 0.2 });

  // A two-seat sofa, back to the near wall, facing the room.
  const sofa = new THREE.Group();
  sofa.position.set(-3.2, 0, 0.75);
  sofa.rotation.y = Math.PI / 2;   // faces +x, into the room
  const frame = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.32, 0.85), teal);
  frame.position.y = 0.34;
  sofa.add(frame);
  const back = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.56, 0.2), teal);
  back.position.set(0, 0.66, 0.33);
  sofa.add(back);
  const backRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1.86, 14), teal);
  backRoll.rotation.z = Math.PI / 2;
  backRoll.position.set(0, 0.94, 0.33);
  sofa.add(backRoll);
  [-0.95, 0.95].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.85, 14), teal);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(ax, 0.6, 0.0);
    sofa.add(arm);
  });
  [-0.45, 0.45].forEach((cx) => {
    const cu = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.16, 0.76), teal);
    cu.position.set(cx, 0.58, -0.02);
    sofa.add(cu);
  });
  [-0.62, 0.62].forEach((cx, i) => {
    const cu = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.44, 0.14), terra);
    cu.position.set(cx, 0.78, 0.24);
    cu.rotation.x = -0.2;
    cu.rotation.z = i ? -0.08 : 0.08;
    sofa.add(cu);
  });
  [[-0.82, -0.34], [0.82, -0.34], [-0.82, 0.34], [0.82, 0.34]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.025, 0.18, 8), metal);
    leg.position.set(lx, 0.09, lz);
    sofa.add(leg);
  });
  scene.add(sofa);

  // Armchair at a conversation angle to the sofa, not facing a screen.
  const chair = new THREE.Group();
  chair.position.set(-0.95, 0, 1.55);
  chair.rotation.y = -2.1;
  const cFrame = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.3, 0.8), teal);
  cFrame.position.y = 0.34;
  chair.add(cFrame);
  const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.54, 0.18), teal);
  cBack.position.set(0, 0.64, 0.31);
  chair.add(cBack);
  [-0.44, 0.44].forEach((ax) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.8, 14), teal);
    arm.rotation.x = Math.PI / 2;
    arm.position.set(ax, 0.58, 0.0);
    chair.add(arm);
  });
  const cCu = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.15, 0.7), teal);
  cCu.position.set(0, 0.56, -0.02);
  chair.add(cCu);
  const cThrow = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.4, 0.13), terra);
  cThrow.position.set(0, 0.74, 0.2);
  cThrow.rotation.x = -0.22;
  chair.add(cThrow);
  [[-0.38, -0.3], [0.38, -0.3], [-0.38, 0.3], [0.38, 0.3]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.022, 0.2, 8), metal);
    leg.position.set(lx, 0.1, lz);
    chair.add(leg);
  });
  scene.add(chair);

  // Low square work table in warm wood: a mug and a notebook, nothing else.
  const table = new THREE.Group();
  table.position.set(-2.15, 0, 1.35);
  const top = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.08, 1.0), wood);
  top.position.y = 0.42;
  table.add(top);
  [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]].forEach(([lx, lz]) => {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.4, 0.07), wood);
    leg.position.set(lx, 0.2, lz);
    table.add(leg);
  });
  const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.055, 0.11, 14),
    new THREE.MeshStandardMaterial({ color: 0xe9e3d7, roughness: 0.45 }));
  mug.position.set(0.26, 0.515, 0.14);
  table.add(mug);
  const note = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.025, 0.34),
    new THREE.MeshStandardMaterial({ color: 0xd8cfba, roughness: 0.95 }));
  note.position.set(-0.18, 0.475, -0.1);
  note.rotation.y = 0.16;
  table.add(note);
  scene.add(table);

  // Floor lamp in the corner behind the sofa.
  const lamp = new THREE.Group();
  lamp.position.set(-4.5, 0, 1.6);
  const lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.04, 16), metal);
  lBase.position.y = 0.02;
  lamp.add(lBase);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 1.55, 10), metal);
  pole.position.y = 0.79;
  lamp.add(pole);
  const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, 0.26, 18, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xe8dfcc, roughness: 0.9, side: THREE.DoubleSide,
      emissive: 0xffe6b8, emissiveIntensity: 0.35 }));
  shade.position.y = 1.62;
  lamp.add(shade);
  const lampLight = new THREE.PointLight(0xffd9a0, 0.22, 5.5);
  lampLight.position.set(0, 1.55, 0);
  lamp.add(lampLight);
  scene.add(lamp);

  // Tall plant in the opposite corner.
  const plant = new THREE.Group();
  plant.visible = false;   // cartoon plant removed; a modelled plant replaces it later
  plant.position.set(-0.25, 0, 1.95);
  const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.17, 0.44, 14),
    new THREE.MeshStandardMaterial({ color: 0x8a6a52, roughness: 0.9 }));
  pot.position.y = 0.22;
  plant.add(pot);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.036, 0.78, 8),
    new THREE.MeshStandardMaterial({ color: 0x4a3a28, roughness: 0.9 }));
  stem.position.y = 0.78;
  plant.add(stem);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x2f6b46, roughness: 0.95 });
  [[0, 1.24, 0, 0.22], [0.18, 1.08, 0.09, 0.16], [-0.16, 1.06, -0.07, 0.15], [0.03, 1.36, -0.1, 0.14]].forEach(([lx, ly, lz, r]) => {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), leafMat);
    leaf.position.set(lx, ly, lz);
    leaf.scale.y = 0.85;
    plant.add(leaf);
  });
  scene.add(plant);

  // The office's own poster on a slim freestanding panel behind the sofa, so
  // the corner carries the office's language instead of a generic picture.
  const panel = new THREE.Group();
  panel.position.set(-4.3, 0, 0.9);
  panel.rotation.y = 0.5;
  const board = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.95, 0.06),
    new THREE.MeshStandardMaterial({ color: 0xe4dccb, roughness: 0.95 }));
  board.position.y = 1.6;
  panel.add(board);
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 1.74),
    new THREE.MeshStandardMaterial({ map: tex('poster-ahlan.jpg'), roughness: 0.95 }));
  poster.position.set(0, 1.6, 0.035);
  panel.add(poster);
  [-0.42, 0.42].forEach((px) => {
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.7, 0.06), metal);
    post.position.set(px, 0.35, 0);
    panel.add(post);
  });
  scene.add(panel);
}

function buildProps() {
  const loader = new THREE.TextureLoader();
  const map = (f) => {
    const t = loader.load('static/textures/' + f);
    // three r147 decodes sRGB through `encoding`; `colorSpace` is the newer
    // name. Set both so a texture is never read as linear and washed out.
    if (THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  // Posters on the back wall, either side of the window.
  [[-9.4, 2.9, 'poster-1.png'], [-6.0, 2.9, 'poster-2.png']].forEach(([x, y, f]) => {
    const poster = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1.55),
      new THREE.MeshStandardMaterial({ map: map(f), roughness: 0.9 }));
    poster.position.set(x, y, -12.54);
    scene.add(poster);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.65, 0.05),
      new THREE.MeshStandardMaterial({ color: 0x241a12, roughness: 0.8 }));
    frame.position.set(x, y, -12.58);
    scene.add(frame);
  });
  // Planted pots along the right wall.
  [[12.5, -6.0], [12.5, 4.4]].forEach(([x, z]) => {
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.32, 0.8, 16),
      new THREE.MeshStandardMaterial({ map: map('pot-1.png'), roughness: 0.85 }));
    pot.position.set(x, 0.4, z);
    pot.castShadow = true; pot.receiveShadow = true;
    scene.add(pot);
    const leaves = new THREE.Mesh(new THREE.SphereGeometry(0.52, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0x2f7d4f, roughness: 0.85 }));
    leaves.position.set(x, 1.15, z);
    leaves.scale.set(1, 0.9, 1);
    scene.add(leaves);
  });
}
 buildWallFurniture();
 buildOfficeClutter();
 buildGrandCommanderHQ();
 buildBreakCorner();
 buildDecor();
 buildProps();
 buildReception();
 scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

 // Eight workstations: one per agent on the roster, plus a spare seat.
 deskSlots = [];
 // Two tight pods of four, facing each other across a 2 m central aisle.
 // Close enough that one agent could hand a sheet to the next desk.
 [[-3.0, 0], [3.0, 1]].forEach(([cx, pod]) => {
 for (let r = 0; r < 2; r++) {
 for (let c = 0; c < 2; c++) {
 const x = cx + (c - 0.5) * 2.1;
 const z = -5.2 + r * 2.3;
 const color = SECTOR_COLORS[(r + c + pod) % SECTOR_COLORS.length];
 const screenMeshes = createTacticalDesk(x, z, color);
 deskSlots.push({ x, z, color, screenMeshes });
 }
 }
 });


 const tower = new THREE.Group();
 tower.position.set(9.4, 0, -10.4);
 const mast = new THREE.Mesh(
 new THREE.CylinderGeometry(0.24, 0.4, 5.5, 12),
 new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 })
 );
 mast.position.y = 2.75;
 tower.add(mast);
 // No wireframe dish: glowing geometry belongs in a game, not an office.
 radarDish = null;
 scene.add(tower);

 // No floating orbs: pale discs drifting through an office read as broken light fittings.
 }

 function createSeatedPerson(agent, idx) {
 // A seated office figure: hips on the chair, thighs forward under the desk,
 // hands on the keyboard. Built to the same rig contract the animation loop
 // already drives (rightUpper / rightLower / leftArm / legs / mug / ring).
 const group = new THREE.Group();
 const isLeader = !!agent.is_leader;
 const accentColor = isLeader ? 0xf59e0b : 0x22c55e;
 const shirtColor = isLeader ? 0x3f4a35 : [0x3b4658, 0x4a4038, 0x384a44, 0x4a3b45][idx % 4];
 const shirtMat = new THREE.MeshStandardMaterial({ color: shirtColor, roughness: 0.85, metalness: 0.0 });
 const trousersMat = new THREE.MeshStandardMaterial({ color: 0x2a2f38, roughness: 0.9 });
 const skinMat = new THREE.MeshStandardMaterial({ color: 0xc79a7c, roughness: 0.7 });
 const hairMat = new THREE.MeshStandardMaterial({ color: 0x241b16, roughness: 0.9 });
 const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.15, roughness: 0.6 });

 const ring = new THREE.Mesh(
 new THREE.RingGeometry(0.42, 0.47, 28),
 new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide, transparent: true, opacity: 0.16 })
 );
 ring.rotation.x = -Math.PI / 2;
 ring.position.y = 0.02;
 group.add(ring);

 // hips + torso
 const hips = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.16, 0.26), trousersMat);
 hips.position.set(0, 0.5, 0.02);
 group.add(hips);
 const torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.46, 0.24), shirtMat);
 torso.position.set(0, 0.79, 0.0);
 group.add(torso);
 const collar = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.06, 0.2), shirtMat);
 collar.position.set(0, 1.03, 0.0);
 group.add(collar);
 const badge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.02), accentMat);
 badge.position.set(0.12, 0.86, 0.13);
 group.add(badge);

 // head
 const headGroup = new THREE.Group();
 headGroup.position.set(0, 1.16, 0.0);
 const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 18, 14), skinMat);
 head.scale.set(0.92, 1.05, 0.95);
 headGroup.add(head);
 const hair = new THREE.Mesh(new THREE.SphereGeometry(0.12, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.62), hairMat);
 hair.position.y = 0.015;
 headGroup.add(hair);
 group.add(headGroup);

 // arms: shoulder -> elbow -> hand, hands land near the keyboard
 const mkArm = (side) => {
 const upper = new THREE.Group();
 upper.position.set(side * 0.21, 0.98, 0.0);
 const uMesh = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.3, 0.11), shirtMat);
 uMesh.position.y = -0.15;
 upper.add(uMesh);
 const lower = new THREE.Group();
 lower.position.y = -0.3;
 const lMesh = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.28, 0.1), skinMat);
 lMesh.position.y = -0.14;
 lower.add(lMesh);
 const hand = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.06, 0.11), skinMat);
 hand.position.y = -0.3;
 lower.add(hand);
 upper.add(lower);
 group.add(upper);
 return { upper, lower };
 };
 const right = mkArm(1);
 const left = mkArm(-1);
 right.upper.rotation.x = -0.95;
 right.lower.rotation.x = -0.55;
 left.upper.rotation.x = -0.95;
 left.lower.rotation.x = -0.55;

 // legs: thighs forward under the desk, shins down to the floor
 const legs = [];
 [-0.1, 0.1].forEach(lx => {
 const legGrp = new THREE.Group();
 legGrp.position.set(lx, 0.48, 0.0);
 const thigh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.42), trousersMat);
 thigh.position.set(0, -0.02, -0.21);
 legGrp.add(thigh);
 const shin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.42, 0.13), trousersMat);
 shin.position.set(0, -0.24, -0.42);
 legGrp.add(shin);
 const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.07, 0.24), new THREE.MeshStandardMaterial({ color: 0x171412, roughness: 0.8 }));
 shoe.position.set(0, -0.45, -0.48);
 legGrp.add(shoe);
 group.add(legGrp);
 legs.push(legGrp);
 });

 // mug in the right hand, shown when the agent is on a break
 const mug = new THREE.Mesh(
 new THREE.CylinderGeometry(0.04, 0.036, 0.09, 12),
 new THREE.MeshStandardMaterial({ color: 0xe6dfd2, roughness: 0.4 })
 );
 mug.position.set(0, -0.34, 0.03);
 mug.visible = false;
 right.lower.add(mug);

 group.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
 addContactShadow(group, 0, 0.0, 1.0, 1.0, 0.35);

 return {
 group, rightUpper: right.upper, rightLower: right.lower, leftArm: left.upper, legs, mug,
 head: headGroup, ring, accentColor, isLeader,
 state: agent.status === 'working' ? 'working' : 'break',
 saluteTimer: 0, targetPos: new THREE.Vector3(), deskIdx: idx % 30, agent
 };
 }

 function createSoldierRig(agent, idx) {
 const group = new THREE.Group();
 const isLeader = !!agent.is_leader;
 const baseColor = isLeader ? 0x3b4a2f : UNIFORM_COLORS[idx % UNIFORM_COLORS.length];
 const accentColor = isLeader ? 0xf59e0b : 0x22c55e;

 const armorMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.45, metalness: 0.35 });
 const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6, metalness: 0.4 });
 const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a78b, roughness: 0.65 });
 const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.2 });

 const ring = new THREE.Mesh(
 new THREE.RingGeometry(0.58, 0.76, 28),
 new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })
 );
 ring.rotation.x = -Math.PI / 2;
 ring.position.y = 0.03;
 group.add(ring);

 const legs = [];
 [-0.17, 0.17].forEach(x => {
 const legGrp = new THREE.Group();
 legGrp.position.set(x, 0.82, 0);
 const leg = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.75, 0.24), armorMat);
 leg.position.y = -0.37;
 legGrp.add(leg);
 const boot = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.32), darkMat);
 boot.position.set(0, -0.74, 0.04);
 legGrp.add(boot);
 group.add(legGrp);
 legs.push(legGrp);
 });

 const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.78, 0.34), armorMat);
 torso.position.y = 1.22;
 group.add(torso);
 const vest = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.46, 0.38), darkMat);
 vest.position.y = 1.26;
 group.add(vest);
 const rankBar = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.4), accentMat);
 rankBar.position.y = 1.38;
 group.add(rankBar);

 const headGroup = new THREE.Group();
 headGroup.position.y = 1.82;
 headGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), skinMat));
 const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.26, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58), armorMat);
 helmet.position.y = 0.06;
 headGroup.add(helmet);
 const visor = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.12), accentMat);
 visor.position.set(0, 0.04, 0.17);
 headGroup.add(visor);
 group.add(headGroup);

 const leftArm = new THREE.Group();
 leftArm.position.set(-0.42, 1.52, 0);
 const lMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.68, 0.2), armorMat);
 lMesh.position.y = -0.3;
 leftArm.add(lMesh);
 group.add(leftArm);

 const rightUpper = new THREE.Group();
 rightUpper.position.set(0.42, 1.52, 0);
 const rUpperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.36, 0.2), armorMat);
 rUpperMesh.position.y = -0.16;
 rightUpper.add(rUpperMesh);
 const rightLower = new THREE.Group();
 rightLower.position.set(0, -0.34, 0);
 const rLowerMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.34, 0.18), armorMat);
 rLowerMesh.position.y = -0.15;
 rightLower.add(rLowerMesh);
 const rHand = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.14), skinMat);
 rHand.position.y = -0.34;
 rightLower.add(rHand);

 // 3D Coffee Mug in right hand (shown when soldier is at Break Corner!)
 const mug = new THREE.Mesh(
 new THREE.CylinderGeometry(0.08, 0.07, 0.16, 10),
 new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.3 })
 );
 mug.position.set(0, -0.42, 0.08);
 mug.visible = false;
 rightLower.add(mug);

 rightUpper.add(rightLower);
 group.add(rightUpper);

 const rifle = createRifleMesh(accentColor);
 rifle.position.set(0, 1.25, -0.24);
 rifle.rotation.z = 0.65;
 group.add(rifle);

 return {
 group, rightUpper, rightLower, leftArm, legs, mug, head: headGroup, ring, accentColor,
 isLeader, state: agent.status === 'working' ? 'working' : 'break',
 saluteTimer: 0, targetPos: new THREE.Vector3(), deskIdx: idx % 30, agent
 };
 }

 function init() {
 const container = document.getElementById('army3dStage');
 if (!container || typeof THREE === 'undefined' || initialized) return;
 initialized = true;

 labelsContainer = document.getElementById('army3dLabels');
 const w = container.clientWidth || 960;
 const h = container.clientHeight || 540;

 scene = new THREE.Scene();
 scene.background = new THREE.Color(0xb3aa9c);
 scene.fog = null;

 camera = new THREE.PerspectiveCamera(54, w / h, 0.1, 160);
 renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
 renderer.shadowMap.enabled = true;
 renderer.shadowMap.type = THREE.PCFSoftShadowMap;
 if (THREE.sRGBEncoding) renderer.outputEncoding = THREE.sRGBEncoding;
 renderer.toneMapping = THREE.ACESFilmicToneMapping;
 renderer.toneMappingExposure = 0.95;
 renderer.physicallyCorrectLights = true;
 renderer.setSize(w, h);
 renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
 container.insertBefore(renderer.domElement, container.firstChild);

 // Daylight through the back window: one real sun with soft shadows, a low
 // ambient fill so shadows are not black, and warm ceiling pendants.
 scene.add(new THREE.HemisphereLight(0xdfe9f2, 0x4a3b2c, 0.32));
 const sun = new THREE.DirectionalLight(0xfff2df, 1.35);
 sun.position.set(-11, 15, -26);
 sun.target.position.set(-2, 0, 2);
 sun.castShadow = true;
 sun.shadow.mapSize.set(2048, 2048);
 sun.shadow.bias = -0.0004;
 sun.shadow.normalBias = 0.02;
 sun.shadow.radius = 3;
 sun.shadow.camera.left = -24;
 sun.shadow.camera.right = 24;
 sun.shadow.camera.top = 24;
 sun.shadow.camera.bottom = -24;
 sun.shadow.camera.near = 1;
 sun.shadow.camera.far = 80;
 scene.add(sun);
 scene.add(sun.target);
 const rimLight = new THREE.DirectionalLight(0x9fc4e8, 0.25);
 rimLight.position.set(-16, 14, -14);
 scene.add(rimLight);
 accentLight = new THREE.PointLight(0xf59e0b, 1.2, 26);
 accentLight.position.set(0, 6.5, -9.5);
 scene.add(accentLight);
 // Ceiling pendants: the fittings were three white discs floating at 4.9 m
 // under a ceiling that never enters the frame. The fittings are gone; the
 // light they cast stays, because the room is lit by it.
 [[-6.5, 4.9, -4], [6.5, 4.9, -4], [0, 4.9, 5]].forEach(([px, py, pz]) => {
 const pl = new THREE.PointLight(0xffe9c8, 0.4, 16, 1.6);
 pl.position.set(px, py - 0.2, pz);
 scene.add(pl);
 });
 // A real HDRI (Poly Haven, CC0) lit the room: the synthetic gradient sky was
 // only ever a stand-in and it is why every surface looked like plastic. If the
 // loader or the file is unavailable the synthetic map is still used.
 // Keep the HDRI as a soft fill, not a second sun: without this every
 // standard material takes the full environment and the room goes white.
 function capEnvIntensity() {
   scene.traverse((o) => {
     if (!o.isMesh || !o.material) return;
     const mats = Array.isArray(o.material) ? o.material : [o.material];
     mats.forEach((m) => {
       if (m && m.isMeshStandardMaterial) {
         m.envMapIntensity = (m.userData && m.userData.keepEnv) ? m.envMapIntensity : 0.4;
       }
     });
   });
 }
 scene.environment = buildEnvironmentMap();
 (function loadHDRI() {
   if (!THREE.RGBELoader) return;
   new THREE.RGBELoader().load('static/hdri/brown_photostudio_02_1k.hdr', (hdr) => {
     hdr.mapping = THREE.EquirectangularReflectionMapping;
     const pmrem = new THREE.PMREMGenerator(renderer);
     const rt = pmrem.fromEquirectangular(hdr);
     pmrem.dispose();
     scene.environment = rt.texture;
     hdr.dispose();
     capEnvIntensity();
   }, undefined, () => {});
 })();
 setTimeout(() => { try { capEnvIntensity(); } catch (e) {} }, 1200);

 buildBaseEnvironment();

 renderer.domElement.addEventListener('pointerdown', e => { isDragging = true; autoOrbit = false; desiredCam = null; prevX = e.clientX; });
 window.addEventListener('pointerup', () => { isDragging = false; });
 window.addEventListener('pointermove', e => {
 if (!isDragging) return;
 camAngle -= (e.clientX - prevX) * 0.008;
 prevX = e.clientX;
 });
 renderer.domElement.addEventListener('wheel', e => {
 e.preventDefault();
 desiredCam = null;
 camRadius = Math.max(8, Math.min(34, camRadius + e.deltaY * 0.015));
 }, { passive: false });

 window.addEventListener('resize', () => {
 if (!container || !renderer) return;
 const nw = container.clientWidth || 960;
 const nh = container.clientHeight || 540;
 camera.aspect = nw / nh;
 camera.updateProjectionMatrix();
 renderer.setSize(nw, nh);
 });

 clock = new THREE.Clock();
 animate();
 }

 function focusCamera(preset) {
 autoOrbit = false;
 if (preset === 'hq') {
  desiredCam = { angle: 0.0, radius: 9.2, height: 7.6, target: new THREE.Vector3(0, 0.9, -3.2) };
 } else if (preset === 'break') {
  desiredCam = { angle: 0.65, radius: 9.5, height: 5.8, target: new THREE.Vector3(8.0, 1.2, 6.4) };
 } else if (preset === 'armory') {
 desiredCam = { angle: -1.1, radius: 10.5, height: 5.8, target: new THREE.Vector3(-10.4, 1.5, -3.8) };
 } else {
 autoOrbit = true;
 desiredCam = { angle: 0.30, radius: 2.4, height: 2.4, target: new THREE.Vector3(6.6, 0.85, -5.24) };
 }
 }

 function setCommanderAvatar(url) {
 if (!commanderScreenMesh || !url || typeof THREE === 'undefined') return;
 new THREE.TextureLoader().load(url + '?t=' + Date.now(), tex => {
 commanderScreenMesh.material = new THREE.MeshBasicMaterial({ map: tex });
 commanderScreenMesh.material.needsUpdate = true;
 });
 }

 function setHallTheme(hexColor) {
 if (!initialized) return;
 const c = parseInt(String(hexColor || '#22c55e').replace('#', ''), 16) || 0x22c55e;
 if (accentLight) accentLight.color.setHex(c);
 // The floor stays one matte colour whatever the hall; only the accent light
 // takes the hall colour, so the room never turns into a colour-coded board.
 }

 function syncSoldiers(agents) {
 if (!initialized) init();
 if (!scene) return;

 soldierRigs.forEach(r => scene.remove(r.group));
 soldierRigs.clear();
 emptyLabelSpots = [];
 if (labelsContainer) labelsContainer.innerHTML = '';

 let breakIdx = 0;
 agents.forEach((a, i) => {
 const slot = deskSlots[i % deskSlots.length] || { x: 0, z: 0, color: 0x22c55e, screenMeshes: [] };
 const isWorking = a.status === 'working';
 const connected = !a.wiring || a.wiring.state !== 'needs_key';

 const paint = (status) => {
 if (!slot.screenMeshes || !slot.screenMeshes.length) return;
 const tex = createMonitorTexture(a.current_task || a.role || '', status, slot.color, a.wiring && a.wiring.state);
 slot.screenMeshes.forEach(m => {
 m.material = new THREE.MeshBasicMaterial({ map: tex });
 m.material.needsUpdate = true;
 });
 };

 // Everyone gets a seat and a figure. An agent whose model has no key still
 // sits at its desk; the screen and the label say what it is waiting for.
 if (!connected) paint('empty');

 const rig = createSeatedPerson(a, i);
 paint(isWorking ? 'working' : 'idle');

 if (a.is_leader) {
 // Leader stands on the elevated Grand Commander HQ stage!
 rig.targetPos.set(0, 0.9, -11.0);
 rig.group.position.copy(rig.targetPos);
 rig.group.rotation.y = 0; // Facing the army!
 // Real state, not a pose: an idle commander stands at HQ doing nothing.
 rig.state = isWorking ? 'working' : 'break';
 } else if (isWorking) {
 rig.targetPos.set(slot.x, 0, slot.z + 0.72);
 rig.group.position.copy(rig.targetPos);
 rig.group.rotation.y = 0;
 rig.state = 'working';
 } else {
 // Sitting at its own desk, leaned back: present but not working.
 rig.targetPos.set(slot.x, 0, slot.z + 0.86);
 rig.group.position.copy(rig.targetPos);
 rig.group.rotation.y = 0.22;
 rig.state = 'break';
 rig.mug.visible = true;
 }

 scene.add(rig.group);

 if (labelsContainer) {
 const el = document.createElement('div');
 el.className = 'soldier-label';
 el.id = 's-label-' + a.id;
 const badge = a.is_leader ? ' ' : '';
 // The label states how the desk is connected, never how it looks: a
 // figure is seated at every desk, so 'فاضي' would contradict the scene.
 const stateTxt = !connected ? ' · محتاج مفتاح' : (a.status === 'working' ? ' · شغال' : ' · جاهز');
 // سند ونور اسمهم ثابت ومكتوب فوق أصلاً؛ السطر ده بس للوكلاء
 // اللي لسه ما اختاروش اسم (أو لسه من غير مفتاح).
 const isInternal = !!(a.wiring && a.wiring.state === 'internal');
 // The name the agent chose for itself is the one people should read; the
 // model it runs on goes underneath as a small tag. An agent that has not
 // chosen yet shows its model name and no second line: we do not invent a
 // name for it, and we do not print the same 'has not chosen' sentence
 // seven times across the room.
 const aliasTxt = (a.chosen_name || '').trim();
 const pillName = aliasTxt || a.name;
 const aliasHtml = aliasTxt ? `<div class="s-alias">${a.name}</div>` : '';
 const taskTxt = (a.status === 'working' && a.current_task) ? ` · ${a.current_task}` : '';
 el.innerHTML = `<div class="salute-bubble" id="s-bubble-${a.id}">أمرك يا فندم! </div>
 <div class="s-name">${badge}${pillName}</div>
 ${aliasHtml}
 <div class="s-task">${stateTxt}${taskTxt}</div>`;
 el.onclick = () => { if (window.openAgentModal) window.openAgentModal(a.id); };
 labelsContainer.appendChild(el);
 rig.labelEl = el;
 rig.bubbleEl = document.getElementById('s-bubble-' + a.id);
 }
 // Every desk gets a real person; the procedural rig stays hidden behind it.
 attachHuman(slot, rig, a.status === 'working');
 soldierRigs.set(a.id, rig);
 });
 }

 
// --- real human avatars -----------------------------------------------------
// One downloaded model is reused for every desk (clone per agent, one network
// fetch). A sitting clip can be dropped in at SITTING_CLIP_URL without any
// other change: if the file is there it plays, otherwise the model's own
// clips are used, otherwise a hand-built seated pose.
// Quaternius "Ultimate Modular Women", CC0 (creativecommons.org/publicdomain/zero/1.0/).
// Rigged, 62 joints, self-contained glTF. Stylized rather than photoreal, which
// is the trade we made to ship a model we are allowed to redistribute.
let HUMAN_MODEL_URL = 'static/models/mpfb-agent.glb';
try { const mq = new URLSearchParams(location.search).get('model'); if (mq) HUMAN_MODEL_URL = 'static/models/mpfb-agent-' + mq + '.glb'; } catch (e) {}
const HUMAN_BAKED = true; // pose and real scale are baked into the GLB
const SITTING_CLIP_URL = 'static/models/sitting-idle.fbx'; // optional drop-in
const HUMAN_HEIGHT = 1.72; // metres: the room is built at real scale
const SEAT_HEIGHT = 0.52; // chair seat is 0.46 + hips
const CHAIR_Z = 0.72; // chair centre, measured from the desk centre
const SEAT_BACK = -0.04; // nudge back so the body rests on the seat, not the edge
// Screenshot helper: ?stage=1 scrolls the room to the top of the viewport.
(function () {
  try {
    if (new URLSearchParams(location.search).get('stage') !== '1') return;
    const css = document.createElement('style');
    css.textContent = 'header,.topbar,.commander-bar{display:none!important}' +
      '#army3dStage{position:fixed!important;top:0!important;left:0!important;width:100vw!important;' +
      'height:100vh!important;min-height:0!important;border-radius:0!important;z-index:9999!important}';
    document.head.appendChild(css);
    const go = () => {
      const st = document.getElementById('army3dStage');
      if (st) {
        // Lift the stage out of any clipped/transformed ancestor so a fixed
        // position resolves against the viewport, not a nested box.
        st.style.setProperty('position', 'fixed', 'important');
        st.style.setProperty('top', '0', 'important');
        st.style.setProperty('left', '0', 'important');
        st.style.setProperty('width', '100vw', 'important');
        st.style.setProperty('height', '100vh', 'important');
        st.style.setProperty('z-index', '9999', 'important');
        st.setAttribute('data-fixed', getComputedStyle(st).position + ':' + st.clientWidth + 'x' + st.clientHeight);
        let el = st.parentElement;
        while (el && el !== document.body) {
          el.style.setProperty('overflow', 'visible', 'important');
          el.style.setProperty('transform', 'none', 'important');
          el.style.setProperty('filter', 'none', 'important');
          el.style.setProperty('contain', 'none', 'important');
          el.style.setProperty('will-change', 'auto', 'important');
          el.style.setProperty('perspective', 'none', 'important');
          el.style.setProperty('backdrop-filter', 'none', 'important');
          el.style.setProperty('background', 'transparent', 'important');
          el.style.setProperty('box-shadow', 'none', 'important');
          el.style.setProperty('border', '0', 'important');
          el.style.setProperty('padding', '0', 'important');
          el.style.setProperty('margin', '0', 'important');
          el = el.parentElement;
        }
        st.scrollIntoView({ block: 'start' }); window.scrollBy(0, -8);
      }
      window.dispatchEvent(new Event('resize'));
    };
    window.__fixCam = { angle: 0.1, radius: 12, height: 1.6, tx: 0, ty: 1.5, tz: -5.5 };
    const qp = new URLSearchParams(location.search);
    if (qp.get('cx') !== null) {
      const px = parseFloat(qp.get('cx')), py = parseFloat(qp.get('cy')), pz = parseFloat(qp.get('cz'));
      const tx = parseFloat(qp.get('tx') || '0'), ty = parseFloat(qp.get('ty') || '1.45'), tz = parseFloat(qp.get('tz') || '-6');
      const dx = px - tx, dz = pz - tz;
      window.__fixCam = { angle: Math.atan2(dx, dz), radius: Math.hypot(dx, dz), height: py, tx, ty, tz };
      window.__absCam = { fov: qp.get('fov') ? parseFloat(qp.get('fov')) : 0 };
      if (qp.get('nolabels') === '1') window.__noLabels = true;
    }
    setTimeout(go, 400); setTimeout(go, 2500);
  } catch (e) {}
})();
const humanMixers = [];
let humanModelPromise = null;

function humanModel() {
  if (!humanModelPromise) {
    humanModelPromise = new Promise((resolve, reject) => {
      if (!(window.THREE && THREE.GLTFLoader)) { reject(new Error('GLTFLoader missing')); return; }
      new THREE.GLTFLoader().load(HUMAN_MODEL_URL, (g) => {
        // The Mixamo conversion is in centimetres; the room is in metres.
        resolve(g);
      }, undefined, reject);
    });
  }
  return humanModelPromise;
}

// The character's colour atlas lives inside the original Mixamo FBX, not in the
// converted GLB, so it is shipped as two small files and applied by material.
// The atlas is drawn for the FBX's UV convention, hence flipY = true.
const HUMAN_ATLAS_URL = 'static/models/tex-body.jpg';
const HUMAN_HAIR_ALPHA_URL = 'static/models/tex-hair-alpha.png';

function loadTexture(url, srgb, flipY) {
  return new Promise((resolve) => {
    if (!(window.THREE && THREE.TextureLoader)) { resolve(null); return; }
    new THREE.TextureLoader().load(url, (t) => {
      if (srgb && THREE.sRGBEncoding) t.encoding = THREE.sRGBEncoding;
      t.flipY = flipY;
      t.anisotropy = 4;
      resolve(t);
    }, undefined, () => resolve(null));
  });
}

async function dressHuman(root) {
  const [atlas, hairAlpha] = await Promise.all([
    loadTexture(HUMAN_ATLAS_URL, true, true),
    loadTexture(HUMAN_HAIR_ALPHA_URL, false, true),
  ]);
  if (!atlas) return;
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => {
      const isHair = /hair/i.test(m.name || '');
      if (isHair) {
        // Hair is a cut-out card: solid dark strands, alpha from the mask.
        m.map = null;
        m.color.set(0x2a1c14);
        m.alphaMap = hairAlpha;
        m.transparent = true;
        m.alphaTest = 0.35;
        m.side = THREE.DoubleSide;
      } else {
        m.map = atlas;
        m.color.set(0xffffff);
      }
      m.metalness = 0.0;
      m.roughness = 0.82;
      m.needsUpdate = true;
    });
  });
}

function bonesOf(root) {
  const bones = {};
  root.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
  });
  return bones;
}

// Seated stance, posed by hand on the Quaternius rig (Hips / UpperLeg.L ...).
// The model is CC0 and ships with locomotion clips only, so the seated pose is
// ours: thighs forward, shins down, feet flat, forearms resting on the thighs.
const SEATED_POSE = {
  UpperLeg_L: { x: -1.42, z: 0.06 },
  UpperLeg_R: { x: -1.42, z: -0.06 },
  LowerLeg_L: { x: 1.36 },
  LowerLeg_R: { x: 1.36 },
  Foot_L: { x: 0.10 },
  Foot_R: { x: 0.10 },
  UpperArm_L: { x: -0.62, z: 0.16 },
  UpperArm_R: { x: -0.62, z: -0.16 },
  LowerArm_L: { x: -0.62 },
  LowerArm_R: { x: -0.62 },
  Torso: { x: 0.05 },
};

function applySeatedPose(root) {
  const bones = {};
  root.traverse((o) => { if (o.isBone) bones[o.name] = o; });
  const set = (name, rot) => {
    const b = bones[name] || bones[name.replace('_', '.')] || bones[name.replace('_L', '.L')];
    if (!b) return;
    b.rotation.x += rot.x || 0;
    if (rot.y) b.rotation.y += rot.y;
    if (rot.z) b.rotation.z += rot.z;
  };
  Object.keys(SEATED_POSE).forEach((k) => set(k, SEATED_POSE[k]));
  root.updateMatrixWorld(true);
}

// Scale to real height, then slide the figure so its hips sit on the chair.
// Every step forces a matrix update: a stale world matrix here is what put the
// figure 93 m under the floor.
function placeHuman(root, slot) {
  if (HUMAN_BAKED) {
    root.position.set(0, 0, 0);
    root.rotation.set(0, Math.PI, 0);
    root.scale.setScalar(1);
    root.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(root);
    const cx = (bb.min.x + bb.max.x) / 2;
    const cz = (bb.min.z + bb.max.z) / 2;
    root.position.set(slot.x - cx, 0, slot.z + CHAIR_Z - cz);
    root.updateMatrixWorld(true);
    return root.position.clone();
  }
  root.position.set(0, 0, 0);
  root.rotation.set(0, Math.PI, 0);
  root.scale.setScalar(1);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const h = (box.max.y - box.min.y) || 1.8;
  root.scale.setScalar(HUMAN_HEIGHT / h);
  root.updateMatrixWorld(true);
  let hips = null;
  root.traverse((o) => { if (!hips && o.isBone && /hips$/i.test(o.name)) hips = o; });
  const v = new THREE.Vector3();
  if (hips) hips.getWorldPosition(v); else v.set(0, 0, 0);
  root.position.set(
    slot.x - v.x,
    SEAT_HEIGHT - v.y,
    slot.z + CHAIR_Z + SEAT_BACK - v.z
  );
  root.updateMatrixWorld(true);
  // Centre the seated body on the chair, not just the hips.
  const posed = new THREE.Box3().setFromObject(root);
  const cx = (posed.min.x + posed.max.x) / 2;
  root.position.x += slot.x - cx;
  root.updateMatrixWorld(true);
  return root.position.clone();
}

async function attachHuman(slot, rig, animate) {
  try {
    const gltf = await humanModel();
    const root = (THREE.SkeletonUtils && THREE.SkeletonUtils.clone)
      ? THREE.SkeletonUtils.clone(gltf.scene)
      : gltf.scene;
    // Bones and clip tracks both come out of three's loaders as "mixamorig4Hips",
    // so they already match -- renaming either side breaks the binding. Only the
    // hips LOOKUP needs to be name-tolerant (done in placeHuman).
    // Animated skinned meshes keep their bind-pose bounds, so they get
    // culled the moment a clip moves them. Turn culling off for these.
    // Skinned meshes are expensive in the shadow pass; seven of them stall the
    // frame. They receive shadows, they do not cast them.
    root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; o.frustumCulled = false; } });
    // A dark navy suit reads as a shadow from across the room. Lift the cloth
    // to an office shirt grey so a seated person is visible at room distance;
    // hair and shoes stay dark.
    root.traverse((o) => {
      if (!o.isMesh || !o.material) return;
      const m = o.material;
      if (/casualsuit/i.test(m.name || '')) m.color.setHex(0xd6dae0);
      if (/skin/i.test(m.name || '')) m.color.setHex(0xd9a985);
    });
    // The sitting clip is baked into the GLB at export time. That matters:
    // the FBX clip applied to the converted skeleton left the arms in a
    // T-pose, because the two files carry different bone rest transforms.
    const clips = []; // this pack has no seated clip; the pose below is ours
    if (clips.length) {
      root.userData.firstTrack = clips[0].tracks && clips[0].tracks[0] ? clips[0].tracks[0].name : 'no-tracks';
      const mixer = new THREE.AnimationMixer(root);
      const action = mixer.clipAction(clips[0]);
      action.play();
      // Settle the pose before measuring: the bind pose is standing, and
      // placing against it would leave her hovering above the seat.
      mixer.update(0.6);
      root.updateMatrixWorld(true);
      // A desk that is not working holds its pose: no reason to update 60
      // skeletons a second for seven idle agents on a phone.
      if (animate) humanMixers.push(mixer);
      root.userData.clipName = clips[0].name || 'clip';
    } else {
      if (!HUMAN_BAKED) applySeatedPose(root);
      root.userData.clipName = HUMAN_BAKED ? 'baked seated pose' : 'manual pose';
    }
    // Cheap stand-in for a real shadow: a soft dark disc under the chair.
    try {
      const blobGeo = new THREE.CircleGeometry(0.42, 20);
      const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
      const blob = new THREE.Mesh(blobGeo, blobMat);
      blob.rotation.x = -Math.PI / 2;
      blob.position.set(slot.x, 0.016, slot.z + CHAIR_Z);
      scene.add(blob);
    } catch (e) {}
    const at = placeHuman(root, slot);
    scene.add(root);
    (window.__humans = window.__humans || []).push({ root, slot });
    if (rig && rig.group) rig.group.visible = false;
    console.log('human at', at.toArray(), 'clip:', root.userData.clipName);
  } catch (err) {
    console.warn('human avatar failed', err);
  }
}

function triggerSalute(agentIds = null, message = 'أمرك يا فندم! ') {
 soldierRigs.forEach((rig, id) => {
 // STRICT MILITARY HIERARCHY: Leader NEVER salutes! Only specialists salute the Leader!
 if (rig.isLeader) return;
 if (!agentIds || agentIds.includes(id)) {
 rig.state = 'salute';
 rig.saluteTimer = 2.8;
 rig.mug.visible = false;
 if (rig.bubbleEl) {
 rig.bubbleEl.textContent = message;
 rig.bubbleEl.classList.add('show');
 }
 }
 });
 }

 function animate() {
 requestAnimationFrame(animate);
 if (!renderer || !scene || !camera) return;
 const dt = clock.getDelta();
 humanMixers.forEach((m) => m.update(dt));

 const t = clock.getElapsedTime();

 if (desiredCam) {
 camAngle = THREE.MathUtils.lerp(camAngle, desiredCam.angle, 0.06);
 camRadius = THREE.MathUtils.lerp(camRadius, desiredCam.radius, 0.06);
 camHeight = THREE.MathUtils.lerp(camHeight, desiredCam.height, 0.06);
 camTarget.lerp(desiredCam.target, 0.06);
 } else if (autoOrbit && !isDragging) {
 camAngle += dt * 0.09;
 }

   if (window.__absCam && window.__absCam.fov) { camera.fov = window.__absCam.fov; camera.updateProjectionMatrix(); }
   if (window.__fixCam) {
     camAngle = window.__fixCam.angle; camRadius = window.__fixCam.radius;
     camHeight = window.__fixCam.height; camTarget.set(window.__fixCam.tx, window.__fixCam.ty, window.__fixCam.tz);
   }
   camera.position.x = camTarget.x + Math.sin(camAngle) * camRadius;
   camera.position.z = camTarget.z + Math.cos(camAngle) * camRadius;
   camera.position.y = camHeight;
   camera.lookAt(camTarget);

 if (radarDish) radarDish.rotation.y += dt * 1.6;
 dataPulses.forEach(p => {
 const slot = deskSlots[p.slotIdx];
 if (!slot) return;
 const u = (Math.sin(t * 1.3 + p.phase) + 1) * 0.5;
 p.mesh.position.set(slot.x * u, 1.4 + Math.sin(u * Math.PI) * 2.8, -12.0 + (slot.z + 12.0) * u);
 });

 const w = renderer.domElement.clientWidth;
 const h = renderer.domElement.clientHeight;
 const labelSpots = [];

 soldierRigs.forEach(rig => {
 if (rig.isLeader) {
 // Leader commanding authority stance (hands clasped/issuing orders — NEVER salutes!)
 rig.rightUpper.rotation.x = THREE.MathUtils.lerp(rig.rightUpper.rotation.x, -0.35 + Math.sin(t * 2) * 0.08, 0.1);
 rig.rightLower.rotation.x = THREE.MathUtils.lerp(rig.rightLower.rotation.x, -0.45, 0.1);
 rig.leftArm.rotation.x = -0.25;
 rig.ring.material.color.setHex(0xf59e0b);
 rig.ring.scale.setScalar(1.0 + Math.sin(t * 3) * 0.08);
 } else if (rig.state === 'salute') {
 rig.saluteTimer -= dt;
 rig.rightUpper.rotation.x = THREE.MathUtils.lerp(rig.rightUpper.rotation.x, -2.35, 0.22);
 rig.rightUpper.rotation.z = THREE.MathUtils.lerp(rig.rightUpper.rotation.z, 0.45, 0.22);
 rig.rightLower.rotation.x = THREE.MathUtils.lerp(rig.rightLower.rotation.x, -1.15, 0.22);
 rig.rightLower.rotation.z = THREE.MathUtils.lerp(rig.rightLower.rotation.z, -0.55, 0.22);
 rig.ring.material.color.setHex(0xf59e0b);
 rig.ring.scale.setScalar(1.0 + Math.sin(t * 10) * 0.12);
 if (rig.saluteTimer <= 0) {
 rig.state = rig.agent.status === 'working' ? 'working' : 'break';
 rig.mug.visible = rig.state === 'break';
 if (rig.bubbleEl) rig.bubbleEl.classList.remove('show');
 }
 } else if (rig.state === 'break') {
 // Sipping coffee animation at Break Corner 
 const sip = Math.max(0, Math.sin(t * 1.6 + rig.deskIdx));
 rig.rightUpper.rotation.x = THREE.MathUtils.lerp(rig.rightUpper.rotation.x, -0.8 - sip * 0.85, 0.12);
 rig.rightUpper.rotation.z = THREE.MathUtils.lerp(rig.rightUpper.rotation.z, 0.18, 0.12);
 rig.rightLower.rotation.x = THREE.MathUtils.lerp(rig.rightLower.rotation.x, -0.6 - sip * 0.5, 0.12);
 rig.leftArm.rotation.x = 0.05;
 rig.ring.material.color.setHex(0xf59e0b);
 rig.mug.visible = true;
 } else {
 // Working / typing at desk
 rig.rightUpper.rotation.x = THREE.MathUtils.lerp(rig.rightUpper.rotation.x, -0.7 + Math.sin(t * 6) * 0.14, 0.12);
 rig.rightUpper.rotation.z = THREE.MathUtils.lerp(rig.rightUpper.rotation.z, 0, 0.12);
 rig.rightLower.rotation.x = THREE.MathUtils.lerp(rig.rightLower.rotation.x, -0.55, 0.12);
 rig.rightLower.rotation.z = THREE.MathUtils.lerp(rig.rightLower.rotation.z, 0, 0.12);
 rig.leftArm.rotation.x = -0.7 + Math.cos(t * 6) * 0.14;
 rig.ring.material.color.setHex(rig.accentColor);
 rig.ring.scale.setScalar(1.0);
 }

 if (rig.labelEl) {
 const pos = new THREE.Vector3();
 rig.group.getWorldPosition(pos);
 pos.y += 1.9;
 pos.project(camera);
 const x = (pos.x * 0.5 + 0.5) * w;
 const y = (-pos.y * 0.5 + 0.5) * h;
 const bubbleShown = !!(rig.bubbleEl && rig.bubbleEl.classList.contains('show'));
 const dist = camera.position.distanceTo(pos);
 labelSpots.push({ el: rig.labelEl, x, y, h: bubbleShown ? 62 : 34, small: true, visible: pos.z < 1 && y > 6 && y < h - 2 && x > 8 && x < w - 8 });
 }
 });

 emptyLabelSpots.forEach(s => {
 const pos = new THREE.Vector3(s.x, 1.85, s.z);
 pos.project(camera);
 const x = (pos.x * 0.5 + 0.5) * w;
 const y = (-pos.y * 0.5 + 0.5) * h;
 labelSpots.push({ el: s.el, x, y, h: 34, visible: pos.z < 1 });
 });

 // Labels: anchor each pill to its own desk in screen space, then push each
 // cluster apart as a block by row, so four desks that project into the same
 // band of the frame spread out instead of stacking on top of each other.
 if (window.__noLabels) {
 labelSpots.forEach(s => { s.el.style.display = 'none'; });
 renderer.render(scene, camera);
 return;
 }
 const vis = labelSpots.filter(s => s.visible);
 labelSpots.forEach(s => { if (!s.visible) s.el.style.display = 'none'; });

 const clusters = [];
 vis.slice().sort((a, b) => (a.y - b.y) || (a.x - b.x)).forEach(s => {
 const c = clusters.find(c => Math.abs(c.cy - s.y) < 90 && s.x > c.minX - 420 && s.x < c.maxX + 420);
 if (c) {
 c.items.push(s);
 c.cy = c.cy * (c.items.length - 1) / c.items.length + s.y / c.items.length;
 c.minX = Math.min(c.minX, s.x); c.maxX = Math.max(c.maxX, s.x);
 } else {
 clusters.push({ items: [s], cy: s.y, minX: s.x, maxX: s.x });
 }
 });

 clusters.forEach(c => {
 const items = c.items.slice().sort((a, b) => a.x - b.x);
 items.forEach(s => { s.el.classList.remove('is-compact'); s.el.classList.toggle('is-small', !!s.small); });
 let widths = items.map(s => Math.min(s.el.offsetWidth || 90, 170));
 const rowTotal = (ws) => {
 const rows = [[], []];
 ws.forEach((v, i) => rows[i % 2].push(v));
 return rows.map(r => r.reduce((a, b) => a + b, 0) + Math.max(0, r.length - 1) * 8);
 };
 let totals = rowTotal(widths);
 let need = Math.max(totals[0], totals[1]);
 if (need > w * 0.94) {
 items.forEach(s => s.el.classList.add('is-compact'));
 widths = items.map(s => Math.min(s.el.offsetWidth || 70, 150));
 totals = rowTotal(widths);
 need = Math.max(totals[0], totals[1]);
 }
 const cx = items.reduce((a, s) => a + s.x, 0) / items.length;
 const startX = Math.max(6, Math.min(cx - need / 2, w - need - 6));
 const rows = [[], []];
 items.forEach((s, i) => rows[i % 2].push({ s, w: widths[i] }));
 rows.forEach((row, ri) => {
 let cursor = startX + (need - totals[ri]) / 2;
 row.forEach(({ s, w: wI }) => {
 const x = cursor + wI / 2;
 cursor += wI + 8;
 const y = Math.max(s.y - ri * 68, 46);
 s.el.style.transform = `translate(-50%, -100%) translate(${x}px, ${y}px)`;
 s.el.style.display = 'block';
 });
 });
 });

 renderer.render(scene, camera);
 }

 window.Army3D = { init, syncSoldiers, triggerSalute, setCommanderAvatar, setHallTheme, focusCamera };
 if (document.readyState === 'loading') {
 document.addEventListener('DOMContentLoaded', () => init());
 } else {
 init();
 }
})();


