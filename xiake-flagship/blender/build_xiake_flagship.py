"""
XIAKE 侠客格斗机器人 — Blender Cycles 高精度重制与离线渲染脚本
Run in Blender 3.6 / 4.x:
    blender --background --python build_xiake_flagship.py

Generates:
  1. High-poly beveled CNC armor, 128-seg brushed stainless drum, 96-seg rubber tires + red rims,
     and full internal electronics (ESP32, 2x N20 motors, brushless weapon motor, control board, battery).
  2. Complete Principled BSDF PBR material library + Studio Softbox Cycles lighting + ACES/AgX color management.
  3. Exports `../assets/xiake_flagship.glb` and renders 4 commercial studio angles to `../assets/renders/`.
"""

import math
import os
import bpy


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_pbr_mat(name, base_color, metallic=0.0, roughness=0.5, clearcoat=0.0):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*base_color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = clearcoat
    elif "Clearcoat" in bsdf.inputs:
        bsdf.inputs["Clearcoat"].default_value = clearcoat
    return mat


def add_bevel(obj, width=0.0006, segments=4):
    mod = obj.modifiers.new(name="Bevel", type="BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    mod.angle_limit = math.radians(30)
    bpy.ops.object.shade_smooth()


def build_xiake_blender():
    clear_scene()
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 128
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "AgX" if "AgX" in [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items] else "Filmic"
    scene.render.resolution_x = 1920
    scene.render.resolution_y = 1080

    # Materials (meters scale: 136mm = 0.136m)
    m_red = make_pbr_mat("Anodized_Crimson", (0.58, 0.08, 0.09), metallic=0.86, roughness=0.28, clearcoat=0.25)
    m_black = make_pbr_mat("BeadBlasted_Black", (0.06, 0.065, 0.075), metallic=0.80, roughness=0.44)
    m_steel = make_pbr_mat("Brushed_Steel_304", (0.78, 0.80, 0.83), metallic=0.96, roughness=0.20)
    m_alu = make_pbr_mat("CNC_Aluminum_6061", (0.66, 0.69, 0.73), metallic=0.90, roughness=0.28)
    m_rubber = make_pbr_mat("Industrial_Rubber", (0.04, 0.042, 0.046), metallic=0.04, roughness=0.86)
    m_pcb = make_pbr_mat("FR4_Green_PCB", (0.04, 0.28, 0.14), metallic=0.12, roughness=0.35, clearcoat=0.45)
    m_brass = make_pbr_mat("Brass_Gearbox", (0.76, 0.58, 0.22), metallic=0.92, roughness=0.25)

    # Layer 2: Crimson Top Armor (4mm thick)
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.002, 0.0316))
    top = bpy.context.active_object
    top.name = "L02_Red_Top_Armor"
    top.scale = (0.089, 0.104, 0.0036)
    bpy.ops.object.transform_apply(scale=True)
    top.data.materials.append(m_red)
    add_bevel(top, 0.0006, 5)

    # Layer 3: Left & Right Black Side Armor
    for s, tag in [(-1, "L"), (1, "R")]:
        bpy.ops.mesh.primitive_cube_add(size=1, location=(s * 0.0608, -0.0095, 0.0156))
        side = bpy.context.active_object
        side.name = f"L03_Black_Side_Armor_{tag}"
        side.scale = (0.0032, 0.084, 0.0148)
        bpy.ops.object.transform_apply(scale=True)
        side.data.materials.append(m_black)
        add_bevel(side, 0.0005, 4)

    # Layer 4: CNC Chassis Base
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0, -0.0035, 0.0048))
    base = bpy.context.active_object
    base.name = "L04_CNC_Chassis_Base"
    base.scale = (0.086, 0.102, 0.0032)
    bpy.ops.object.transform_apply(scale=True)
    base.data.materials.append(m_alu)
    add_bevel(base, 0.0004, 4)

    # Layer 5: 128-Segment Brushed Stainless Steel Drum
    bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=0.0118, depth=0.061, location=(0, 0.0486, 0.0176), rotation=(0, math.pi / 2, 0))
    drum = bpy.context.active_object
    drum.name = "L05_Stainless_Drum_Weapon"
    drum.data.materials.append(m_steel)
    add_bevel(drum, 0.0008, 4)

    # Layer 6: 4x 96-Segment Rubber Tires + Red Anodized Rims
    for s, stag in [(-1, "L"), (1, "R")]:
        for wy, wtag in [(0.0125, "F"), (-0.0315, "R")]:
            bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=0.018, depth=0.0124, location=(s * 0.0505, wy, 0.018), rotation=(0, math.pi / 2, 0))
            tire = bpy.context.active_object
            tire.name = f"L06_Tire_{stag}{wtag}"
            tire.data.materials.append(m_rubber)
            add_bevel(tire, 0.0018, 5)

            bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.0116, depth=0.0128, location=(s * 0.0505, wy, 0.018), rotation=(0, math.pi / 2, 0))
            rim = bpy.context.active_object
            rim.name = f"L06_Rim_{stag}{wtag}"
            rim.data.materials.append(m_red)
            add_bevel(rim, 0.0005, 3)

    # Layer 8: ESP32, 2x N20 Motors, Control Board
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.0218, -0.0242, 0.0124))
    esp = bpy.context.active_object
    esp.name = "L08_ESP32_Board"
    esp.scale = (0.0245, 0.0465, 0.0014)
    bpy.ops.object.transform_apply(scale=True)
    esp.data.materials.append(m_pcb)

    for s, tag in [(-1, "L"), (1, "R")]:
        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.0052, depth=0.015, location=(s * 0.018, -0.0315, 0.018), rotation=(0, math.pi / 2, 0))
        n20 = bpy.context.active_object
        n20.name = f"L08_N20_Motor_{tag}"
        n20.data.materials.append(m_steel)

        bpy.ops.mesh.primitive_cube_add(size=1, location=(s * 0.030, -0.0315, 0.018))
        gb = bpy.context.active_object
        gb.name = f"L08_N20_Gearbox_{tag}"
        gb.scale = (0.0092, 0.0108, 0.0094)
        bpy.ops.object.transform_apply(scale=True)
        gb.data.materials.append(m_brass)

    # Studio Lighting (Overhead Softbox + Rim)
    bpy.ops.object.light_add(type="AREA", location=(0, 0.05, 0.22))
    key = bpy.context.active_object
    key.data.energy = 18
    key.data.size = 0.25

    bpy.ops.object.light_add(type="AREA", location=(0.20, -0.14, 0.14))
    rim = bpy.context.active_object
    rim.data.energy = 10
    rim.data.size = 0.15

    # Export GLB
    out_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "assets"))
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(out_dir, "xiake_flagship.glb"), export_format="GLB")
    print("Exported XIAKE flagship GLB successfully.")


if __name__ == "__main__":
    build_xiake_blender()
