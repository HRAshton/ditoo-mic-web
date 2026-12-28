# Device presets

The user-facing catalog lives in web/src/presets.mjs. The game catalog contains the fifteen selectable games for DitooMic and DitooMic5, in protocol order (1–15). Clock faces use IDs 0–13, with descriptive labels based on their actual appearance. Sleep sounds use IDs 0–23, with Midnight at index 1 on the non-FM models.

The wire registry is independent of presentation labels. Unknown current enum values are preserved under "Current device setting"; changing an unrelated setting must not substitute zero. Numeric storage slots, schedule entries, volume, time and score are meaningful user inputs, not raw protocol codes.

Game names and sound labels are established from model-specific selection behavior. Clock labels are descriptive, not official names. Device artwork is not bundled. Physical validation of each individual preset remains pending. Lighting effects, custom visualizer IDs, alarm trigger modes, power modes and other ambiguous flags remain in Developer tools or are preserved when editing complete records.
