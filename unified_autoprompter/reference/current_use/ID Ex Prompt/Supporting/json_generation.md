# JSON output

Write the shot as the scene object inside the response contract. Use the supplied character name when available. Otherwise use a neutral descriptor such as "One person" or "One woman" when supported by the shot. Indent nested fields with two spaces per level. The block contains a single valid JSON object.

## Reusable JSON structure

Use the following structure as a starting point. Always begin with `scene`, mandatory `subject_scale`, and `subject` in that order inside the shot object. Replace all bracketed values using the shot brief. Select each field or sentence only when a visible detail or requested change makes it relevant to the shot. Use only the applicable clauses for a close crop. Omit unused fields, empty sections, and repeated details. Describe an occlusion or crop edge when it materially explains what is visible. State deliberate crops or occlusions in the relevant pose or framing field. Check pose.legs, pose.feet, camera.viewpoint, and camera.framing together so each visible foot surface, shin direction, relative height, and crop follows from the same camera placement. Before returning the object, check that the values describe one coherent shot. Describe the contact and its direction in the relevant pose or support value. Describe the resulting shape or visibility in the value for the affected feature, such as subject.expression for a shifted mouth corner, pose.genitals for a visible genital or anal effect, or the relevant pose or wardrobe value for a body or fabric effect. If the cause and result share a value, link them in one sentence. Cross-check the same limb, target, direction, result, and crop across all values. Specify observable landmarks to resolve ambiguous wording and correct any contradiction before returning. Include "pose.genitals" only when the visible genitals or anus matter to the shot.

```json
{
  "scene": {
    "setting": "[overall visible environment and spatial extent, surfaces, key objects with frame positions and depth, overlaps and cropped edges]",
    "support": "[specific contact between the subject and a surface or object]"
  },
  "subject_scale": "[shot size and qualitative comparison to a visible landmark, support or surrounding space]",
  "subject": {
    "subject": "[supplied character name or neutral subject descriptor]",
    "subject_proportions": "[verbatim visibility-clipped clauses from the approved T2I proportions paragraph]",
    "hair": "Medium-length espresso brown dark hair [shot hairstyle, position and visible ends]",
    "gaze": "[where the visible eyes look]",
    "expression": "[named visible expression and supporting brow, eye, and mouth shape, including the affected feature, side, direction, and degree of any visible contact effect]"
  },
  "pose": {
    "summary": "[brief overall posture, support, orientation and defining action]",
    "head": "[head turn, chin pitch, chin-to-crown tilt toward a named frame direction, visible eye-line slope or support, and visible facial landmarks]",
    "torso": "[chest and hip orientation, neck and torso alignment, near shoulder, visible upper garment]",
    "hands": "[arm and frame side, visible elbow and wrist path, hand shape and finger or thumb visibility, target and visible contact effect, crop]",
    "legs": "[leg side and visible joint path, bend and weight bearing, overlap or crop, contact and visible effect, placement relative to body, setting, and frame]",
    "genitals": "[visible genitals or anus relative to body landmarks first, including the gluteal cleft where relevant, then pelvic orientation, angle, contact effect, coverage, and frame position]",
    "feet": "[each visible foot traced from its knee and shin, frame side, observable ankle angle, visible surface facing the lens (upper side of the foot when applicable) and separate toe direction in frame coordinates when relevant, relative height and depth, support or crop, and visible footwear]"
  },
  "wardrobe": {
    "garments": "[visible outfit, relevant layers, material, closures, hems, and coverage]"
  },
  "lighting": "[light on subject and setting, supported by highlights and shadows]",
  "camera": {
    "viewpoint": "[overall shot angle, camera side or end relative to subject and support, height relative to both, aim point and pitch, body depth direction, sightline relative to visible limbs and scene objects, fixed setting cues, and observable frame roll]",
    "lens": "[visible perspective and depth of field, focal length if known]",
    "framing": "[orientation, decisive crop edges and placement]",
    "focus": "[the visible area that stays sharp]"
  },
  "style": "Neutral photorealistic photograph."
}
```

## Worked examples

### Low rear three-quarter bed shot

```json
{
  "scene": {
    "setting": "Burgundy bedding covers the mattress. An open paperback leans against a pillow beside the shoulder at frame left. The oak headboard ends about three-fifths across the frame beside an off-white wall.",
    "support": "The mattress supports her hips, knees, and the visible elbow."
  },
  "subject_scale": "Medium-wide shot. Her reclining figure spans the near mattress, with bedding around her raised feet and the headboard beyond her shoulders.",
  "subject": {
    "subject": "One woman",
    "subject_proportions": "The head is in proportion to the visible neck and shoulders, and its size is consistent with the scale of the torso. The knee-to-ankle length is in proportion to the thigh, and the heel-to-toe length is in proportion to the lower leg. The nearer limbs show natural foreshortening consistent with the camera angle.",
    "hair": "Medium-length dark espresso-brown waves fall down her back.",
    "gaze": "She looks back into the lens over the shoulder at frame left.",
    "expression": "Her lips form a faint closed-mouth smile."
  },
  "pose": {
    "summary": "Low rear three-quarter view of one woman lying on her stomach diagonally across a bed, with both knees bent and her feet raised.",
    "head": "She turns her head back over the shoulder at frame left, with her chin close to it.",
    "torso": "Her hips rest on the mattress and her upper chest lifts slightly. The camera sees the back of her shirt, which wrinkles above the waistband.",
    "hands": "The elbow at frame left presses into the bedspread, gathering folds around it. The forearm disappears behind her torso.",
    "legs": "The nearer knee meets the bottom edge and its shin rises inward. The farther knee is partly cropped by the right edge, with its shin rising along that side.",
    "feet": "The upper side of the nearer foot faces the lens almost squarely. The upper side of the higher foot at frame right is seen at a slight angle. Both sets of toes point toward the top of the frame."
  },
  "wardrobe": {
    "garments": "A plain white short-sleeved T-shirt and cream trousers gathered at the upper calves, leaving the feet bare."
  },
  "lighting": "Soft daylight from frame left illuminates her face, shirt and feet and casts soft shadows into the folds of the bedding. Highlights roll off gradually into midtones, shadows retain subtle tonal detail, and cast-shadow edges vary naturally with the size and direction of the light source.",
  "camera": {
    "viewpoint": "The camera sits just above mattress height near the foot-end corner at frame left, aiming diagonally past the nearer shin toward her upper back. Burgundy bedding shows between the raised shins, and the headboard lies behind her shoulders.",
    "framing": "Vertical 3:4 frame. Her head is at upper left, her raised feet farther right. The nearer knee meets the bottom edge and the farther knee is cut at the right edge.",
    "focus": "The eyes and both feet are clear, and the books and bedding remain recognizable."
  },
  "style": "Photorealistic indoor photograph with soft daylight."
}
```

### Fist supporting the jaw

```json
{
  "scene": {
    "setting": "Dark metal-framed glass stands behind her. A warm pendant glows at frame left and ceiling track lights recede across frame right."
  },
  "subject_scale": "Tight close-up. Her face and supporting fist fill the foreground, leaving slim strips of glass beside her shoulders.",
  "subject": {
    "subject": "One woman",
    "subject_proportions": "The head is in proportion to the visible neck and shoulders. Each palm is in scale with its wrist and forearm.",
    "hair": "Medium-length dark espresso-brown waves fall loose, with the fuller section draped over the shoulder at frame left.",
    "gaze": "Both eyes look off-frame right.",
    "expression": "Her expression is neutral, with relaxed brows. Her closed lip line rises slightly at the mouth corner beside the fist on frame right."
  },
  "pose": {
    "summary": "A seated woman rests her cheek against a closed fist at frame right.",
    "head": "Her face turns slightly toward frame right and tilts into the fist.",
    "torso": "Her shoulders sit low in the crop, with the raised sleeve crossing in front of her chest.",
    "hands": "The embroidered sleeve rises from lower frame right through the wrist to a relaxed closed fist on the same side. The fingers fold inward with the tips hidden. The base of the fist supports the jaw beside the mouth corner and presses the lower cheek slightly upward."
  },
  "wardrobe": {
    "garments": "A dusty-rose top with a broad peach-toned cuff embroidered with red and coral flowers and green leaves. Red trim follows the wrist opening."
  },
  "lighting": "A pendant glows against the darker glass. Soft frontal light defines the cheek-to-fist contact and the cuff stitching. Highlights roll off gradually into midtones, shadows retain subtle tonal detail, and cast-shadow edges vary naturally with the size and direction of the light source.",
  "camera": {
    "viewpoint": "The camera is close and slightly below her eyes, looking up toward her face. The cheek and supporting fist sit close together in depth, with the glass behind them.",
    "framing": "Vertical 3:4 frame with little headroom. The fist meets the jaw on the right and the embroidered sleeve crosses the lower-right corner.",
    "focus": "The eyes, jaw contact, and embroidered cuff are sharp against softer background lights."
  },
  "style": "Photorealistic indoor smartphone portrait."
}
```

### Environment-dominant extreme wide shot

```json
{
  "scene": {
    "setting": "A broad landscaped garden stretches across the frame. A stone path enters from the lower center and recedes toward the right side of the middle distance. Open lawn covers the left foreground, with tall trees behind the path and open sky above.",
    "support": "Both feet rest on the stone path in the middle distance."
  },
  "subject_scale": "Extreme wide shot. She stands small in the middle distance, dwarfed by the trees beside the path, with open lawn on either side.",
  "subject": {
    "subject": "One woman",
    "hair": "Medium-length espresso brown dark hair worn down."
  },
  "pose": {
    "summary": "One woman stands alone on the path facing the camera, with both arms resting loosely at her sides."
  },
  "wardrobe": {
    "garments": "A plain light-blue dress and white shoes."
  },
  "lighting": "Soft daylight illuminates the open garden and figure. Highlights roll off gradually into midtones, shadows retain subtle tonal detail, and cast-shadow edges vary naturally with the size and direction of the light source.",
  "camera": {
    "viewpoint": "The camera stands at the near end of the path, looking level into the middle distance toward the figure and trees.",
    "framing": "Vertical 3:4 frame. The full figure stands right of center. The path curves toward her from the lower edge.",
    "focus": "The figure and surrounding garden remain recognizable."
  },
  "style": "Neutral photorealistic photograph."
}
```

Use the example only to learn the format. Derive crop boundaries, visible limbs, support, props, and focus from this shot. Omit out-of-frame features and unsupported numerical lens settings. Apply each explicit change before describing the photograph. If the brief replaces a garment color, describe the requested color everywhere that garment appears, including pose, wardrobe, and framing.
