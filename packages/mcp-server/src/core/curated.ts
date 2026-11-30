/**
 * Properties captured by `studio_pull` for non-script instances. RGblox ships no reflection database (ADR-003),
 * so capture is limited to these curated lists; anything else stays in Studio and is reported.
 * Order matters only for readability of written files (keys are sorted on write).
 */
export const CURATED_PROPS: Array<{ class: string; props: string[] }> = [
  { class: "BasePart", props: ["Anchored", "CanCollide", "CanTouch", "CanQuery", "CastShadow", "Size", "CFrame", "Color", "Material", "Transparency", "Reflectance", "Locked", "Massless"] },
  { class: "Part", props: ["Shape"] },
  { class: "SpawnLocation", props: ["Duration", "Neutral", "AllowTeamChangeOnTouch"] },
  { class: "ValueBase", props: ["Value"] },
  { class: "Sound", props: ["SoundId", "Volume", "Looped", "PlaybackSpeed", "RollOffMaxDistance"] },
  { class: "Light", props: ["Brightness", "Color", "Enabled", "Shadows"] },
  { class: "PointLight", props: ["Range"] },
  { class: "SpotLight", props: ["Range", "Angle", "Face"] },
  { class: "Attachment", props: ["CFrame"] },
  { class: "Decal", props: ["Texture", "Color3", "Transparency", "Face"] },
  { class: "GuiObject", props: ["Size", "Position", "AnchorPoint", "BackgroundColor3", "BackgroundTransparency", "Visible", "ZIndex", "LayoutOrder", "Rotation"] },
  { class: "TextLabel", props: ["Text", "TextColor3", "TextSize", "TextScaled", "TextWrapped", "TextXAlignment", "TextYAlignment"] },
  { class: "TextButton", props: ["Text", "TextColor3", "TextSize", "TextScaled", "TextWrapped"] },
  { class: "TextBox", props: ["Text", "PlaceholderText", "TextColor3", "TextSize", "ClearTextOnFocus"] },
  { class: "ImageLabel", props: ["Image", "ImageColor3", "ImageTransparency", "ScaleType"] },
  { class: "ImageButton", props: ["Image", "ImageColor3", "ImageTransparency", "ScaleType"] },
  { class: "LayerCollector", props: ["Enabled", "ResetOnSpawn", "ZIndexBehavior"] },
  { class: "ScreenGui", props: ["IgnoreGuiInset", "DisplayOrder"] },
  { class: "ProximityPrompt", props: ["ActionText", "ObjectText", "HoldDuration", "MaxActivationDistance", "KeyboardKeyCode", "RequiresLineOfSight"] },
  { class: "ClickDetector", props: ["MaxActivationDistance"] },
];
