import type { AvatarScene } from "@met4citizen/talkinghead";

export const LUKAS_AVATAR_URL = "/avatars/avatarsdk.glb";

export function styleLukas(scene: AvatarScene): void {
  scene.traverse(({ material, geometry }) => {
    if (!material || Array.isArray(material)) return;

    switch (material.name) {
      case "outfit_top":
        material.map = null;
        material.color?.setHex(0x585c65);
        material.roughness = 0.88;
        break;
      case "AvatarHead": {
        material.color?.setHex(0xd5b9a5);
        material.roughness = 0.78;
        material.specularIntensity = 0.2;

        // Hair is baked into this mesh. Feather a tint over its crown and back.
        const position = geometry?.getAttribute("position");
        if (!geometry || !position) break;
        const colors = position.clone();
        for (let index = 0; index < position.count; index++) {
          const hairline = position.getZ(index) > 0.025 ? 1.755 : 1.718;
          const coverage = Math.max(0, Math.min(1, (position.getY(index) - hairline) / 0.025));
          colors.setXYZ(index, 1 - coverage * 0.66, 1 - coverage * 0.72, 1 - coverage * 0.74);
        }
        geometry.setAttribute("color", colors);
        material.vertexColors = true;
        break;
      }
      case "AvatarBody":
        material.color?.setHex(0xd5b9a5);
        material.roughness = 0.78;
        break;
      case "AvatarLeftEyeball":
      case "AvatarRightEyeball":
        material.color?.setHex(0xe1dbd3);
        material.roughness = 0.38;
        material.specularIntensity = 0.35;
        break;
    }
  });
}
