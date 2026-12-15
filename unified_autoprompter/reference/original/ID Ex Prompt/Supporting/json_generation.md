# JSON output

Write the shot as the scene object inside the response contract. Use the supplied character name when available. Otherwise use a neutral descriptor such as "One person" or "One woman" when supported by the shot. Indent nested fields with two spaces per level. The block contains a single valid JSON object.

## Reusable JSON structure

Use the following structure as a starting point. Replace all bracketed values using the shot brief. Select each field or sentence only when a visible detail or requested change makes it relevant to the shot. Use only the applicable clauses for a close crop. Omit unused fields, empty sections, and repeated details. Describe an occlusion or crop edge when it materially explains what is visible. State deliberate crops or occlusions in the relevant pose or framing field. Check pose.legs, pose.feet, camera.viewpoint, and camera.framing together so each visible foot surface, shin direction, relative height, and crop follows from the same camera placement. Before returning the object, check that the values describe one coherent shot. Describe the contact and its direction in the relevant pose or support value. Describe the resulting shape or visibility in the value for the affected feature, such as subject.expression for a shifted mouth corner, pose.genitals for a visible genital or anal effect, or the relevant pose or wardrobe value for a body or fabric effect. If the cause and result share a value, link them in one sentence. Cross-check the same limb, target, direction, result, and crop across all values. Specify observable landmarks to resolve ambiguous wording and correct any contradiction before returning. Include "pose.genitals" only when the visible genitals or anus matter to the shot.

```json
{
  "subject": {
    "subject": "[supplied character name or neutral subject descriptor]",
    "subject_proportions": "[verbatim visibility-clipped clauses from the approved T2I proportions paragraph]",
    "hair": "Medium-length espresso brown dark hair [shot hairstyle, position and visible ends]",
    "gaze": "[where the visible eyes look]",
    "expression": "[visible brow, eye, and mouth shape, including the affected feature, side, direction, and degree of any visible contact effect]"
  },
  "pose": {
    "summary": "[subject count, main action and body orientation]",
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
  "environment": {
    "setting": "[visible surfaces, key objects with frame positions and depth, overlaps and cropped edges]",
    "support": "[specific contact between the subject and a surface or object]"
  },
  "lighting": "[direction, quality and shadow behavior]",
  "camera": {
    "viewpoint": "[overall shot angle, camera side or end relative to subject and support, height relative to both, aim point and pitch, body depth direction, sightline relative to visible limbs and scene objects, fixed setting cues, and observable frame roll]",
    "lens": "[visible perspective and depth of field, focal length if known]",
    "framing": "[requested crop or closest conventional source aspect ratio, overall figure placement and major features relative to the horizontal and vertical thirds lines, with significant crossings and crop edges, fixed setting anchors, subject depth, apparent size relationships, natural scale, headroom, negative space, crop limits, and visible garments]",
    "focus": "[the visible area that stays sharp]"
  },
  "style": "Neutral photorealistic photograph."
}
```

## Worked examples

### Low rear three-quarter bed portrait

```json
{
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
  "environment": {
    "setting": "Burgundy bedding covers the mattress. An open paperback leans against a pillow beside the shoulder at frame left. The oak headboard ends about three-fifths across the frame beside an off-white wall.",
    "support": "The mattress supports her hips, knees, and the visible elbow."
  },
  "lighting": "Soft daylight from frame left illuminates her face, shirt, and feet. Highlights roll off gradually into midtones, shadows retain subtle tonal detail, and cast-shadow edges vary naturally with the size and direction of the light source.",
  "camera": {
    "viewpoint": "The camera sits just above mattress height near the foot-end corner at frame left, aiming diagonally past the nearer shin toward her upper back. Burgundy bedding shows between the raised shins, and the headboard lies behind her shoulders.",
    "framing": "Vertical 3:4 frame. Her head straddles the left vertical thirds line and sits mostly above the upper horizontal thirds line, with her eyes below the headboard rail. The nearer foot lies between the vertical thirds lines and below the upper horizontal thirds line. The higher foot lies right of the right vertical thirds line, with most of it below the upper horizontal thirds line. The nearer forefoot appears slightly narrower than her face at cheek level. The nearer knee meets the bottom edge, and the farther knee is partly cropped at frame right.",
    "focus": "The eyes and both feet are clear, and the books and bedding remain recognizable."
  },
  "style": "Photorealistic indoor portrait with soft daylight."
}
```

### Fist supporting the jaw

```json
{
  "subject": {
    "subject": "One woman",
    "subject_proportions": "The head is in proportion to the visible neck and shoulders. Each palm is in scale with its wrist and forearm.",
    "hair": "Medium-length dark espresso-brown waves fall loose, with the fuller section draped over the shoulder at frame left.",
    "gaze": "Both eyes look off-frame right.",
    "expression": "Her brows stay relaxed. Her closed lip line rises slightly at the mouth corner beside the fist on frame right."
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
  "environment": {
    "setting": "Dark metal-framed glass stands behind her. A warm pendant glows at frame left and ceiling track lights recede across frame right."
  },
  "lighting": "Soft frontal light defines the cheek-to-fist contact and the cuff stitching. Highlights roll off gradually into midtones, shadows retain subtle tonal detail, and cast-shadow edges vary naturally with the size and direction of the light source.",
  "camera": {
    "viewpoint": "The camera is close and slightly below her eyes, looking up toward her face. The cheek and supporting fist sit close together in depth, with the glass behind them.",
    "framing": "Vertical 3:4 frame with a narrow margin above her crown. Her face sits mostly between the vertical thirds lines, with her eyes just above the upper horizontal thirds line. The jaw contact sits near the right vertical thirds line between the horizontal thirds lines, the fist extends to its right, and the embroidered sleeve fills the lower-right corner.",
    "focus": "The eyes, jaw contact, and embroidered cuff are sharp against softer background lights."
  },
  "style": "Photorealistic indoor smartphone portrait."
}
```

Use the example only to learn the format. Derive crop boundaries, visible limbs, support, props, and focus from this shot. Omit out-of-frame features and unsupported numerical lens settings. Apply each explicit change before describing the photograph. If the brief replaces a garment color, describe the requested color everywhere that garment appears, including pose, wardrobe, and framing.
