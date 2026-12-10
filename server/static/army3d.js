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
 let accentLight = null;
 let commanderScreenMesh = null;
 let soldierRigs = new Map();
 let deskSlots = []; // [{x, z, color, screenMeshes: []}]
 let breakSlots = []; // [{x, z}] inside the 3D Coffee Break Corner
 let labelsContainer = null;
 let emptyLabelSpots = [];
 let isDragging = false, prevX = 0, camAngle = 0.34, camRadius = 15.5, camHeight = 18.5;
 let camTarget = new THREE.Vector3(0, 0.4, -3.2);
 let desiredCam = null; // { angle, radius, height, target }
 let autoOrbit = true;
 let dataPulses = [];
 let initialized = false;

 const SECTOR_COLORS = [0xf59e0b, 0x06b6d4, 0x22c55e, 0xa855f7];
 const UNIFORM_COLORS = [0x355e3b, 0x2b4560, 0x425638, 0x3b4958, 0x4f5d3a, 0x2e4053];

 function createMonitorTexture(title, status, hexColor) {
 const c = document.createElement('canvas');
 c.width = 256;
 c.height = 128;
 const ctx = c.getContext('2d');
 const col = '#' + (hexColor || 0x22c55e).toString(16).padStart(6, '0');
 const isWorking = status === 'working';
 const isEmpty = status === 'empty';

 ctx.fillStyle = isWorking ? '#051310' : '#0b0f17';
 ctx.fillRect(0, 0, 256, 128);
 ctx.strokeStyle = isWorking ? col : (isEmpty ? '#334155' : '#334155');
 ctx.lineWidth = 4;
 ctx.strokeRect(4, 4, 248, 120);

 ctx.fillStyle = isWorking ? col : '#64748b';
 ctx.font = 'bold 17px sans-serif';
 ctx.textAlign = 'right';
 ctx.fillText(isWorking ? '● شغال' : (isEmpty ? '○ مقعد فاضي' : ' فاضي'), 242, 30);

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
 ctx.fillText(isEmpty ? '> مش متوصل بمفتاح' : '> مستني شغل', 242, 102);
 }
 ctx.textAlign = 'left';
 const tex = new THREE.CanvasTexture(c);
 tex.needsUpdate = true;
 return tex;
 }

 function createRifleMesh(accentColor) {
 const rifle = new THREE.Group();
 const gunMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.85, roughness: 0.25 });
 const glowMat = new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.7 });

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

 const deskMat = new THREE.MeshStandardMaterial({ color: 0x1e2a38, metalness: 0.5, roughness: 0.4 });
 const legMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.6, roughness: 0.4 });
 const glowMat = new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.55, roughness: 0.2 });

 const top = new THREE.Mesh(new THREE.BoxGeometry(1.85, 0.1, 0.9), deskMat);
 top.position.y = 0.88;
 desk.add(top);

 const trim = new THREE.Mesh(new THREE.BoxGeometry(1.87, 0.05, 0.05), glowMat);
 trim.position.set(0, 0.88, -0.45);
 desk.add(trim);

 [-0.82, 0.82].forEach(lx => {
 const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.86, 0.78), legMat);
 leg.position.set(lx, 0.43, 0);
 desk.add(leg);
 });

 const screenMeshes = [];
 const defaultTex = createMonitorTexture('مفيش تاسك', 'idle', accentColor);
 [-0.42, 0.42].forEach((mx, idx) => {
 const stand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.08), legMat);
 stand.position.set(mx, 1.05, -0.22);
 desk.add(stand);

 const frame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.46, 0.04), legMat);
 frame.position.set(mx, 1.32, -0.22);
 frame.rotation.y = idx === 0 ? 0.14 : -0.14;
 desk.add(frame);

 const face = new THREE.Mesh(
 new THREE.PlaneGeometry(0.7, 0.4),
 new THREE.MeshBasicMaterial({ map: defaultTex })
 );
 face.position.set(0, 0, 0.025);
 frame.add(face);
 screenMeshes.push(face);
 });

 const kb = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.04, 0.2), legMat);
 kb.position.set(0, 0.95, 0.18);
 desk.add(kb);

 const seat = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.58), legMat);
 seat.position.set(0, 0.52, 0.85);
 desk.add(seat);
 const back = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.72, 0.08), legMat);
 back.position.set(0, 0.88, 1.12);
 desk.add(back);
 const chairPost = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.18, 0.5, 8), legMat);
 chairPost.position.set(0, 0.25, 0.85);
 desk.add(chairPost);

 const rifle = createRifleMesh(accentColor);
 rifle.position.set(0.98, 0.85, 0.0);
 rifle.rotation.z = 1.35;
 desk.add(rifle);

 scene.add(desk);
 return screenMeshes;
 }

 function buildBreakCorner() {
 // Warm cozy 3D Coffee Break Corner on the right-front wing (x=15.5, z=10.5)
 const lounge = new THREE.Group();
 lounge.position.set(8.0, 0, 6.4);

 const floorMat = new THREE.MeshStandardMaterial({ color: 0x2b1f17, roughness: 0.75 });
 const deck = new THREE.Mesh(new THREE.BoxGeometry(8.5, 0.12, 8.5), floorMat);
 deck.position.y = 0.06;
 lounge.add(deck);

 // Warm Amber Lounge Light
 const warmLight = new THREE.PointLight(0xffb74d, 1.4, 16);
 warmLight.position.set(0, 4.5, 0);
 lounge.add(warmLight);

 // Coffee Bar Counter + 3D Espresso Machine
 const barMat = new THREE.MeshStandardMaterial({ color: 0x3e2723, roughness: 0.5, metalness: 0.2 });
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
 new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.9 })
 );
 coffeeLed.position.set(-0.6, 1.55, -2.88);
 lounge.add(coffeeLed);

 // 2 Round Café Tables
 const tblMat = new THREE.MeshStandardMaterial({ color: 0x4e342e, roughness: 0.55 });
 [[-1.8, 0.6], [1.8, 0.6]].forEach(([tx, tz]) => {
 const top = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.08, 20), tblMat);
 top.position.set(tx, 0.86, tz);
 lounge.add(top);
 const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.22, 0.84, 10), barMat);
 leg.position.set(tx, 0.42, tz);
 lounge.add(leg);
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
 new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.55 })
 );
 header.position.y = 2.85;
 armory.add(header);
 for (let i = 0; i < 6; i++) {
 const r = createRifleMesh(i % 2 === 0 ? 0x22c55e : 0xf59e0b);
 r.scale.setScalar(1.35);
 r.position.set(-2.2 + i * 0.88, 1.45, 0.28);
 r.rotation.z = Math.PI / 2;
 armory.add(r);
 }
 const crateMat = new THREE.MeshStandardMaterial({ color: 0x365314, roughness: 0.7, metalness: 0.2 });
 [[-3.6, 0.4, 0.4], [-3.6, 1.2, 0.4], [3.6, 0.4, 0.4]].forEach(([cx, cy, cz]) => {
 const crate = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.78, 0.8), crateMat);
 crate.position.set(cx, cy, cz);
 armory.add(crate);
 });
 scene.add(armory);
 }

 function buildGrandCommanderHQ() {
 const hq = new THREE.Group();
 hq.position.set(0, 0, -10.6);
 hq.scale.setScalar(0.56);
 const stageMat = new THREE.MeshStandardMaterial({ color: 0x162030, metalness: 0.55, roughness: 0.35 });
 const goldMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, emissive: 0xf59e0b, emissiveIntensity: 0.45, metalness: 0.75, roughness: 0.2 });
 const holoMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x38bdf8, emissiveIntensity: 0.55, roughness: 0.15 });

 const tier1 = new THREE.Mesh(new THREE.BoxGeometry(11.5, 0.45, 6.2), stageMat);
 tier1.position.y = 0.22;
 hq.add(tier1);
 const tier2 = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.45, 5.0), stageMat);
 tier2.position.y = 0.68;
 hq.add(tier2);
 const step = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.24, 1.0), goldMat);
 step.position.set(0, 0.12, 3.4);
 hq.add(step);

 const deskMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, metalness: 0.6, roughness: 0.3 });
 const mainDesk = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.05, 1.2), deskMat);
 mainDesk.position.set(0, 1.42, 0.8);
 hq.add(mainDesk);
 [-2.4, 2.4].forEach(sx => {
 const wing = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.05, 2.6), deskMat);
 wing.position.set(sx, 1.42, -0.4);
 hq.add(wing);
 });
 const goldStrip = new THREE.Mesh(new THREE.BoxGeometry(5.7, 0.08, 0.08), goldMat);
 goldStrip.position.set(0, 1.92, 1.42);
 hq.add(goldStrip);

 [-1.75, 0, 1.75].forEach((sx, i) => {
 const scr = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.85, 0.06), holoMat);
 scr.position.set(sx, 2.45, 0.55);
 scr.rotation.y = i === 0 ? 0.28 : (i === 2 ? -0.28 : 0);
 hq.add(scr);
 });

 const throne = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.65, 0.25), deskMat);
 throne.position.set(0, 1.85, -0.8);
 hq.add(throne);

 const pFrame = new THREE.Mesh(new THREE.BoxGeometry(3.1, 3.1, 0.16), goldMat);
 pFrame.position.set(0, 3.9, -2.1);
 hq.add(pFrame);

 commanderScreenMesh = new THREE.Mesh(
 new THREE.PlaneGeometry(2.85, 2.85),
 new THREE.MeshStandardMaterial({ color: 0x0f172a, emissive: 0x1e293b, emissiveIntensity: 0.5 })
 );
 commanderScreenMesh.position.set(0, 3.9, -2.01);
 hq.add(commanderScreenMesh);
 scene.add(hq);
 }

 function buildBaseEnvironment() {
 const floor = new THREE.Mesh(
 new THREE.BoxGeometry(28, 0.4, 26),
 new THREE.MeshStandardMaterial({ color: 0x0e1622, roughness: 0.82, metalness: 0.22 })
 );
 floor.position.y = -0.2;
 scene.add(floor);

 gridHelper = new THREE.GridHelper(26, 26, 0x22c55e, 0x1e293b);
 gridHelper.position.y = 0.01;
 scene.add(gridHelper);

 const wallMat = new THREE.MeshStandardMaterial({ color: 0x141e2c, roughness: 0.7, metalness: 0.35 });
 const backWall = new THREE.Mesh(new THREE.BoxGeometry(28, 6.5, 0.6), wallMat);
 backWall.position.set(0, 3.25, -12.9);
 scene.add(backWall);
 [-13.9, 13.9].forEach(wx => {
 const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.6, 5.2, 26), wallMat);
 sideWall.position.set(wx, 2.6, 0);
 scene.add(sideWall);
 });

 buildGrandCommanderHQ();
 buildBreakCorner();

 // Eight workstations: one per agent on the roster, plus a spare seat.
 deskSlots = [];
 for (let r = 0; r < 2; r++) {
 for (let c = 0; c < 4; c++) {
 const x = (c - 1.5) * 4.4;
 const z = -6.0 + r * 4.6;
 const color = SECTOR_COLORS[(r + c) % SECTOR_COLORS.length];
 const screenMeshes = createTacticalDesk(x, z, color);
 deskSlots.push({ x, z, color, screenMeshes });
 }
 }

 createArmoryRack(-10.9, -3.6, Math.PI / 2);
 createArmoryRack(10.9, -5.4, -Math.PI / 2);

 const tower = new THREE.Group();
 tower.position.set(9.4, 0, -10.4);
 const mast = new THREE.Mesh(
 new THREE.CylinderGeometry(0.24, 0.4, 5.5, 12),
 new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.6, roughness: 0.4 })
 );
 mast.position.y = 2.75;
 tower.add(mast);
 radarDish = new THREE.Mesh(
 new THREE.ConeGeometry(1.3, 0.7, 16, 1, true),
 new THREE.MeshStandardMaterial({ color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.35, wireframe: true })
 );
 radarDish.position.y = 5.7;
 radarDish.rotation.z = Math.PI / 3;
 tower.add(radarDish);
 scene.add(tower);

 for (let i = 0; i < 8; i++) {
 const orb = new THREE.Mesh(
 new THREE.SphereGeometry(0.14, 10, 10),
 new THREE.MeshBasicMaterial({ color: i % 2 === 0 ? 0x22c55e : 0xf59e0b })
 );
 scene.add(orb);
 dataPulses.push({ mesh: orb, slotIdx: (i * 3) % Math.max(1, deskSlots.length), phase: i * 0.9 });
 }
 }

 function createSoldierRig(agent, idx) {
 const group = new THREE.Group();
 const isLeader = !!agent.is_leader;
 const baseColor = isLeader ? 0x3b4a2f : UNIFORM_COLORS[idx % UNIFORM_COLORS.length];
 const accentColor = isLeader ? 0xf59e0b : 0x22c55e;

 const armorMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.45, metalness: 0.35 });
 const darkMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.6, metalness: 0.4 });
 const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a78b, roughness: 0.65 });
 const accentMat = new THREE.MeshStandardMaterial({ color: accentColor, emissive: accentColor, emissiveIntensity: 0.45 });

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
 scene.background = new THREE.Color(0x070c14);
 scene.fog = new THREE.FogExp2(0x070c14, 0.011);

 camera = new THREE.PerspectiveCamera(48, w / h, 0.1, 160);
 renderer = new THREE.WebGLRenderer({ antialias: true });
 renderer.setSize(w, h);
 renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
 container.insertBefore(renderer.domElement, container.firstChild);

 scene.add(new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 1.3));
 const keyLight = new THREE.DirectionalLight(0xffffff, 1.45);
 keyLight.position.set(14, 24, 16);
 scene.add(keyLight);
 const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
 rimLight.position.set(-16, 14, -14);
 scene.add(rimLight);
 accentLight = new THREE.PointLight(0xf59e0b, 1.5, 28);
 accentLight.position.set(0, 7, -9.5);
 scene.add(accentLight);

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
 desiredCam = { angle: 0.0, radius: 10.0, height: 6.4, target: new THREE.Vector3(0, 1.8, -9.6) };
 } else if (preset === 'break') {
 desiredCam = { angle: 0.65, radius: 9.5, height: 5.8, target: new THREE.Vector3(8.0, 1.2, 6.4) };
 } else if (preset === 'armory') {
 desiredCam = { angle: -1.1, radius: 10.5, height: 5.8, target: new THREE.Vector3(-10.4, 1.5, -3.8) };
 } else {
 autoOrbit = true;
 desiredCam = { angle: 0.34, radius: 15.5, height: 18.5, target: new THREE.Vector3(0, 0.4, -3.2) };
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
 if (gridHelper && scene) {
 scene.remove(gridHelper);
 gridHelper = new THREE.GridHelper(42, 42, c, 0x1e293b);
 gridHelper.position.y = 0.01;
 scene.add(gridHelper);
 }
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
 const tex = createMonitorTexture(a.current_task || a.role || '', status, slot.color);
 slot.screenMeshes.forEach(m => {
 m.material = new THREE.MeshBasicMaterial({ map: tex });
 m.material.needsUpdate = true;
 });
 };

 if (!connected) {
 // Empty seat: no soldier, the screen says why. Better than a body
 // standing there pretending a model is connected.
 paint('empty');
 if (labelsContainer) {
 const el = document.createElement('div');
 el.className = 'soldier-label is-empty';
 el.innerHTML = `<div class="s-name">${a.rank ? a.rank + ' ' : ''}${a.name} · <span style="color:#94a3b8">○ مقعد فاضي</span></div>`;
 labelsContainer.appendChild(el);
 emptyLabelSpots.push({ el, x: slot.x, z: slot.z });
 }
 return;
 }

 const rig = createSoldierRig(a, i);
 paint(isWorking ? 'working' : 'idle');

 if (a.is_leader) {
 // Leader stands on the elevated Grand Commander HQ stage!
 rig.targetPos.set(0, 0.9, -11.0);
 rig.group.position.copy(rig.targetPos);
 rig.group.rotation.y = 0; // Facing the army!
 // Real state, not a pose: an idle commander stands at HQ doing nothing.
 rig.state = isWorking ? 'working' : 'break';
 } else if (isWorking) {
 rig.targetPos.set(slot.x, 0, slot.z + 0.68);
 rig.group.position.copy(rig.targetPos);
 rig.group.rotation.y = Math.PI;
 rig.state = 'working';
 } else {
 // Idle soldier goes to 3D Break Corner to drink coffee!
 const bSlot = breakSlots[breakIdx % breakSlots.length];
 breakIdx++;
 rig.targetPos.set(bSlot.x, 0, bSlot.z);
 rig.group.position.copy(rig.targetPos);
 rig.group.rotation.y = Math.PI;
 rig.state = 'break';
 rig.mug.visible = true;
 }

 scene.add(rig.group);

 if (labelsContainer) {
 const el = document.createElement('div');
 el.className = 'soldier-label';
 el.id = 's-label-' + a.id;
 const badge = a.is_leader ? ' ' : '';
 const stateTxt = a.status === 'working' ? ' شغال' : ' فاضي';
 const taskTxt = (a.status === 'working' && a.current_task) ? ` · ${a.current_task}` : '';
 el.innerHTML = `<div class="salute-bubble" id="s-bubble-${a.id}">أمرك يا فندم! </div>
 <div class="s-name">${badge}${a.rank || ''} ${a.name}</div>
 <div class="s-task">${stateTxt}${taskTxt}</div>`;
 el.onclick = () => { if (window.openAgentModal) window.openAgentModal(a.id); };
 labelsContainer.appendChild(el);
 rig.labelEl = el;
 rig.bubbleEl = document.getElementById('s-bubble-' + a.id);
 }
 soldierRigs.set(a.id, rig);
 });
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
 const t = clock.getElapsedTime();

 if (desiredCam) {
 camAngle = THREE.MathUtils.lerp(camAngle, desiredCam.angle, 0.06);
 camRadius = THREE.MathUtils.lerp(camRadius, desiredCam.radius, 0.06);
 camHeight = THREE.MathUtils.lerp(camHeight, desiredCam.height, 0.06);
 camTarget.lerp(desiredCam.target, 0.06);
 } else if (autoOrbit && !isDragging) {
 camAngle += dt * 0.09;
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
 pos.y += 2.4;
 pos.project(camera);
 const x = (pos.x * 0.5 + 0.5) * w;
 const y = (-pos.y * 0.5 + 0.5) * h;
 const bubbleShown = !!(rig.bubbleEl && rig.bubbleEl.classList.contains('show'));
 labelSpots.push({ el: rig.labelEl, x, y, h: bubbleShown ? 62 : 34, visible: pos.z < 1 });
 }
 });

 emptyLabelSpots.forEach(s => {
 const pos = new THREE.Vector3(s.x, 1.85, s.z);
 pos.project(camera);
 const x = (pos.x * 0.5 + 0.5) * w;
 const y = (-pos.y * 0.5 + 0.5) * h;
 labelSpots.push({ el: s.el, x, y, h: 34, visible: pos.z < 1 });
 });

 // De-overlap soldier name labels: sort by screen x, then push any label
 // that would collide with an already-placed one upward, so clusters of
 // soldiers at adjacent desks no longer stack their name pills.
 labelSpots.sort((a, b) => a.x - b.x);
 const placedLabels = [];
 labelSpots.forEach(s => {
 if (!s.visible) { s.el.style.display = 'none'; return; }
 let y = s.y;
 for (let bumps = 0; bumps < 5; bumps++) {
 const hit = placedLabels.find(p => Math.abs(p.x - s.x) < 130 && Math.abs(p.y - y) < Math.max(p.h, s.h));
 if (!hit) break;
 y = hit.y - Math.max(hit.h, s.h) - 6;
 }
 y = Math.max(y, 10);
 placedLabels.push({ x: s.x, y, h: s.h });
 s.el.style.transform = `translate(-50%, -100%) translate(${s.x}px, ${y}px)`;
 s.el.style.display = 'block';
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
