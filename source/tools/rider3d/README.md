# The courier as a rigged 3D model (0.5.0)

Made 8 Dec 2026 after Philip asked for assets "more looking like the reference video, more realistic and authentic ...
including the main character". He picked "3D model from painted art, ~40cr" on a card. **35 Higgsfield credits spent.**

1. Turnaround painted in ChatGPT (Philip's chat): `art/sheets/18-courier-turnaround.png` (1672x941, four views in one
   row: front, three-quarter, side, back; A-pose, no weapon, plain grey background).
2. `python3 cut_turnaround.py ../../art/sheets/18-courier-turnaround.png input/courier` -> four 1024 squares.
3. Higgsfield `multi_image_to_3d` (Meshy): should_texture, enable_rigging, target_polycount 16000, topology triangle,
   rigging_height_meters 1.75, no pose_mode. 35 credits, about four minutes. Raw file: 4.7 MB, 16,000 triangles,
   24 bones (Hips, Spine02/01/Spine, neck, Head, Left/Right UpLeg/Leg/Foot/ToeBase, Shoulder/Arm/ForeArm/Hand).
4. `python3 prep_glb.py generated/courier_meshy_raw.glb ../../assets/models/kl_courier 2048 82`
5. `python3 pack_glb.py ../../assets/models/kl_courier.glb` (828 KB -> 442 KB). Texture JPEG 756 KB.

In the game: `src/render/courier.ts`. poseBiped (toon.ts) still poses the jointed Blender stand-in (now hidden); the
model copies it each frame: hips and spine turns, head turn, legs and arms by two-bone IK to the stand-in's ankles and
hands. The carbine moves from the stand-in's hand to the model's right hand, and the left hand reaches its fore-grip.
Write new poses in poseBiped. If the model files are missing or fail to load, the stand-in shows as before.
HUD portrait: `art/sheets/19-courier-portrait.png` (ChatGPT), cropped to `art/ui/hero.jpg`.
