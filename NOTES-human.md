# Suzie avatar — state 11:55

## Root cause found
The GLB conversion was in centimetres (bbox 166 x 176 x 27). Scaling position
tracks was a red herring: Box3 ignores skinning, so those numbers were the
bind-pose geometry in cm.

Real bug: the FBX clip played on the converted GLB left the ARMS in T-pose
(legs and spine animated fine). Cause: the FBX and the converted skeleton carry
different bone rest transforms, so the same quaternions land wrong.

## Fix (works)
Bake the animation into the GLB at export time:
  static/convert.html -> exporter.parse(fbx, cb, err, {binary:true, animations: fbx.animations})
Then load the GLB with scale 0.01 and play gltf.animations[0]. Verified in
static/suzie-check.html (suzie-check9.png): seated, hands on thighs,
1.669 x 1.764 m, hips world y 0.579.

army3d.js v65: humanModel() sets g.scene.scale 0.01; sittingClip()/FBXLoader
removed; attachHuman plays the baked clip.

## Still to do
1. Room render never landed (headless times out >95 s at tall viewports).
   Need one frame showing her at the desk, centred on the chair.
2. GLB is 8.78 MB, target 2-3 MB. 256 px texture shrink did not take effect.
3. Remove __testCam scaffolding + humanDebug/humanDebug2 divs before deploy.
4. Then the 10 Noor decor files.

## Textures (12:15)
The GLB had ZERO images: the FBX's embedded images had not decoded when the
export ran, so the map was dropped. Extracted the atlas straight out of
suzie-raw.fbx instead:
  - static/models/tex-body.jpg  (1024, from the 4096 atlas, 120 KB)
  - static/models/tex-hair-alpha.png (512 hair mask, 96 KB)
dressHuman() in army3d.js applies them; texture.flipY = true (FBX UV convention).
Hair = solid dark card + alphaMap + alphaTest 0.35.

## Placement bug fixed (12:12)
placeHuman read a stale world matrix and put her 93 m under the floor.
Now: reset transform, force updateMatrixWorld, scale, update, measure hips,
position, update. mixer.update(0.6) before placing so the seated pose is settled.

## Screenshot mode
?stage=1 hides header + commander bar and scrolls the room to the top of the
viewport. Confirm frame: room-suzie8-crop.png (12:15).

## 12:25 — all desks + monitor text (v75)
- attachHuman now runs for EVERY desk (7 Suzie clones), rig hidden behind each.
- createMonitorTexture takes wiring state: '● شغال' / '○ جاهز' / '○ محتاج مفتاح'.
  No more 'فاضي' on a desk that has a person.
- PROBLEM: with 7 clones the headless screenshot no longer finishes inside
  95-105 s (it did with one). Needs a perf pass: skinned meshes should not cast
  shadows (or shadow map smaller), and/or fewer samples. Then re-render.

## Open items from parent (12:23)
1. pale slab across the bottom third of the dashboard frame - not identified yet
   (not the 3.2x0.24x1.0 step at z=3.4, not the ceiling). Look at what sits in
   front of the camera at the default orbit position.
2. framing: room should fill the panel like real10, camera high enough for 7 desks
3. DONE in code (needs the frame)
4. DONE in code (needs the frame)
5. posters (poster-hodoo, poster-shoghl), pots (pot-paper, pot-round),
   props (cup, paper, keyboard) not placed yet. Files in /downloads.

## 12:31 — Suzie REMOVED (licensing)
Mixamo forbids distributing raw character/animation files, so nothing
Mixamo-derived may ship. Moved to /downloads/suzie-local/ (outside the served
tree): human-suzie.glb, sitting-idle.fbx, suzie-raw.fbx, tex-body.jpg,
tex-hair-alpha.png, and the older human.glb (unverified origin).
Deleted static/convert.html, static/suzie-check.html, static/suzie-raw.html.
army3d.js still points at the missing path -> load fails -> procedural rig
fallback (clean degrade).

## Perf (headless wall clock, SwiftShader)
1 skinned human: 56-70 s per shot, completed.
7 skinned humans: never completed; 4 attempts x 2 viewports all hit 95 s,
even after: humans not casting shadows, PCFShadowMap instead of soft, idle
desks holding pose (only "working" mixers update), blob shadows added.
Hypothesis to test next: each SkeletonUtils clone re-uploads its skeleton
instead of sharing; also check geometry/material sharing and skinned draw calls.

## Licensing research (done)
MakeHuman assets are CC0 - verified on
https://static.makehumancommunity.org/about/license.html
("All core assets are shared under Creative Commons, CC0 ... free to do as you
see fit ... no attribution"). App code is AGPL/GPL, assets are not.
Next: find a CC0 rigged human with a seated pose, or a CC0 seated clip.

## Capture camera (added 2026-12-10 15:00)

Stage mode pins the camera every frame from `window.__fixCam`. Screenshot runs can
override it from the query string, which is converted into that same proven path
(an absolute position written straight onto `camera.position` gets overwritten):

    ?stage=1&cx=<camX>&cy=<camY>&cz=<camZ>&tx=<targetX>&ty=<targetY>&tz=<targetZ>&fov=<deg>

`fov` is applied every frame because a later resize pass rebuilds the projection.
The old `stage=1` camera is angle 0.1, radius 12, height 1.6, target (0, 1.5, -5.5).

Frames used for the 15:00 review set, all at 640x480 (800x600 does not finish
inside a 112 s headless budget with the HDRI):

- wide:  no cx params, fov=60  -> default eye-level view, all eight desks
- mid:   no cx params, fov=46  -> same viewpoint, cropped
- close: cx=-0.1 cy=1.5 cz=0.2 tx=-2.2 ty=1.05 tz=-1.4 fov=36

Labels: `labelSpots` are clustered by screen proximity (48 px vertical, 130 px
horizontal), each cluster is laid out left to right with an 8 px gap and
alternating 32 px rows, and the cluster as a whole is centred on its anchors and
clamped inside the canvas. `is-compact` shrinks the pills when a cluster would
exceed 430 px.

Remaining, in the parent's order: figure at close range (hair, face, suit as
sleeves and lapels rather than one shell), poster panel as a real floor-to-head
partition, sofa and armchair as one modelled piece, armory rack review.

## Pushing to GitHub (added 2026-12-10 15:54)

The workspace will not let the agent shell add or change a git remote, so there is
no `origin`. Push to the full URL instead:

1. `tools vault write-file --name "GitHub sand-noor-base deploy token" --key password --return-channel whatsapp`
   The user must have allowed sandbox use once; the file lands at
   `$HOME/.vault/github-sand-noor-base-deploy-token-*/password` in the WORKSPACE box.
2. One-shot askpass helper in /tmp that answers the username with `kareemalsonbaty209`
   and the password with `cat <that file>`; chmod 700.
3. `GIT_ASKPASS=/tmp/ask.sh GIT_TERMINAL_PROMPT=0 git push https://github.com/kareemalsonbaty209/sand-noor-base.git <branch>`
4. Delete the helper and the token file immediately. Never put the token in .git/config,
   a commit, a remote URL in the tree, or a message.

Branch `office-rebuild` was pushed this way (head 81ae790). `main` is still the old
build; merge to main only after the frames are approved.

## Faces: state after the 16:35 run
- Cause of the blank face: MPFB's skin material is a node setup the glTF exporter
  cannot read, so the base mesh exported with NO base-colour texture (material had
  only metallicFactor). Fix: build an explicit ShaderNodeTexImage material on the
  skin with the CC0 skin diffuse (skins/<name>/<name>_diffuse.png) and pack it.
  Export with export_image_format='AUTO' so alpha textures survive.
- Eyes: the eye mesh is MPFB eyes/high-poly (or low-poly). It sits at the head
  surface (bbox y -0.134..-0.111) but the iris does not read; the eyeball texture
  is in the GLB, so the problem is socket geometry / UV scale. Next: two small iris
  discs (dark ring + pupil) parented in front of the eyeballs, or scale the eye
  mesh's UVs.
- Skin tint: currently (0.86,0.70,0.60) multiplied over the diffuse -> too orange.
  Use (1,1,1) and let the diffuse carry the tone, or a light tint per variant.
- Hairline is a hard cap edge from short02.
- mk3.py builds ONE variant to static/models/mpfb-agent-v2.glb (4.7 MB). The app
  picks it up with ?model=v2 (army3d.js reads the query and swaps HUMAN_MODEL_URL).
- Variants plan: loop mk3.py over (skin, hair, clothes) sets, export
  mpfb-agent-a..d.glb, and in army3d.js load per-agent by index instead of cloning
  one model. CC0 options on disk: skins young_/middleage_ x african/asian/caucasian,
  hair short01..short04/afro01/bob01, clothes male_casualsuit01..06 + shoes01..06.
