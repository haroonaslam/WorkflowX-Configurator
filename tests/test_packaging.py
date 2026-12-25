import importlib.util
import asyncio
import base64
import hashlib
import json
import os
import pathlib
import sys
import tempfile
import types
import zipfile
import io
import pytest
import numpy as np
import torch


ROOT = pathlib.Path(__file__).resolve().parents[1]


class _Routes:
    def get(self, _path):
        def decorator(func):
            return func

        return decorator

    def post(self, _path):
        def decorator(func):
            return func

        return decorator


    delete = post


class _Router:
    def routes(self):
        return []

    def add_get(self, *_args, **_kwargs):
        return None

    def add_post(self, *_args, **_kwargs):
        return None

    def add_delete(self, *_args, **_kwargs):
        return None


def _install_comfy_stubs():
    try:
        import aiohttp.web
    except ImportError:
        # Keep real aiohttp available to route tests in the same pytest run.
        aiohttp = types.ModuleType("aiohttp")
        web = types.ModuleType("aiohttp.web")

        def json_response(data, status=200, **_kwargs):
            return {"data": data, "status": status}

        web.json_response = json_response
        aiohttp.web = web
        sys.modules.setdefault("aiohttp", aiohttp)
        sys.modules.setdefault("aiohttp.web", web)

    folder_paths = types.ModuleType("folder_paths")
    folder_paths.get_user_directory = lambda: str(ROOT / ".test_user")
    folder_paths.get_input_directory = lambda: str(ROOT / ".test_input")
    folder_paths.filter_files_content_types = lambda files, _types: list(files)
    folder_paths.models_dir = str(ROOT / ".test_models")
    folder_paths.folder_names_and_paths = {}
    folder_paths.map_legacy = lambda folder_name: folder_name
    folder_paths.get_filename_list = lambda folder_name: []
    folder_paths.get_full_path = lambda folder_name, filename: str(ROOT / ".test_models" / folder_name / filename)
    sys.modules.setdefault("folder_paths", folder_paths)

    server = types.ModuleType("server")
    server.PromptServer = types.SimpleNamespace(
        instance=types.SimpleNamespace(
            routes=_Routes(),
            app=types.SimpleNamespace(router=_Router()),
            add_on_prompt_handler=lambda _handler: None,
        )
    )
    sys.modules.setdefault("server", server)


def _load_package():
    _install_comfy_stubs()
    package_name = "workflowx_configurator_test_package"
    if package_name in sys.modules:
        return sys.modules[package_name]
    spec = importlib.util.spec_from_file_location(
        package_name,
        ROOT / "__init__.py",
        submodule_search_locations=[str(ROOT)],
    )
    module = importlib.util.module_from_spec(spec)
    sys.modules[package_name] = module
    spec.loader.exec_module(module)
    return module


@pytest.fixture(autouse=True)
def isolate_package_profile(tmp_path, monkeypatch):
    # Dependencies may preload real folder_paths/aiohttp before our stubs.
    # Never let these package tests resolve the user's live ComfyUI profile.
    package = _load_package()
    xflows = sys.modules[f"{package.__name__}.xflows_manager"]
    monkeypatch.setattr(xflows, "_user_root", lambda: tmp_path / "disposable-profile")
    monkeypatch.setattr(xflows, "web", types.SimpleNamespace(
        json_response=lambda data, status=200, **kwargs: {"data": data, "status": status}))


def test_combined_package_exports_workflowx_and_afj_nodes():
    module = _load_package()
    try:
        from comfy_api.latest import io as comfy_io

    except ImportError:
        comfy_io = None
    supports_toggle_x = hasattr(getattr(comfy_io, "Autogrow", None), "TemplatePrefix") and hasattr(
        getattr(comfy_io, "MatchType", None), "Template"
    )
    supports_assembler = hasattr(getattr(comfy_io, "Autogrow", None), "TemplateNames")
    assert len(module.NODE_CLASS_MAPPINGS) == 87 + supports_toggle_x + 3 * supports_assembler
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_PromptPauseX"].RETURN_TYPES == ("STRING",)
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_SizesX"].RETURN_TYPES == ("INT", "INT", "LATENT")
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_RetainFaceX"].RETURN_TYPES == ("LATENT", "MASK")
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_RetainX"].RETURN_TYPES == ("LATENT", "MASK")
    assert module.NODE_CLASS_MAPPINGS["CodeX"].RETURN_TYPES == ("STRING",)
    if supports_toggle_x:
        controller = module.NODE_CLASS_MAPPINGS["WorkflowXToggleXController"]
        assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowXToggleXController"] == "ToggleX Controller"
        assert controller.define_schema().inputs[0].template.min == 0
        source_value = object()
        assert controller.execute({"input2": source_value}).result == (source_value,)
        assert "Select one connected input" in controller.validate_inputs({})
    if supports_assembler:
        assembler = module.NODE_CLASS_MAPPINGS["WorkflowXPromptAssemblerX"]
        assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowXPromptAssemblerX"] == "Prompt AssemblerX"
        prompts = {"prompt_10": " moonlight ", "prompt_2": " fog ", "prompt_1": " silence ", "prompt_3": ""}
        result, debug = assembler.execute("custom", prompts, " | ", '["prompt_2"]').result
        assert result == " silence  |  moonlight "
        assert "Slot 2: [OFF]" in debug
        assert assembler.execute("newline", prompts, disabled_slots='["prompt_2"]').result[0] == " silence \n\n moonlight "
        assert assembler.execute("space", {}).result[0] == ""
        assert assembler.check_lazy_status("space", {"prompt_2": None, "prompt_3": None}, disabled_slots='["prompt_2"]') == [
            "prompts.prompt_3"
        ]
        advanced = module.NODE_CLASS_MAPPINGS["WorkflowXPromptAssemblerXAdvanced"]
        # The server can initialize the basic node first when building object info.
        assembler.GET_SCHEMA()
        advanced.GET_SCHEMA()
        assert list(assembler.RETURN_TYPES) == ["STRING", "STRING"]
        assert list(advanced.RETURN_TYPES) == ["STRING", "STRING", "STRING"]
        prompts_with_role = {**prompts, "prompt_1": " <FACE_REF> <OTHER_REF> "}
        raw, debug, resolved = advanced.execute(
            "space", prompts_with_role, disabled_slots='["prompt_2"]', reference_map="face → Picture 1",
            reference_bindings='{"<FACE_REF>":"<Picture 1>"}',
        ).result
        assert raw == " <FACE_REF> <OTHER_REF>   moonlight "
        assert resolved == " <Picture 1> <OTHER_REF>   moonlight "
        spaced = {"prompt_1": "\t hello  ", "prompt_2": "\r\n  ", "prompt_3": "", "prompt_4": " world\n"}
        for node in (assembler, advanced):
            assert node.execute("custom", spaced, "").result[0] == "\t hello  \r\n   world\n"
            assert node.execute("custom", spaced, "|").result[0] == "\t hello  |\r\n  | world\n"
        assert "\n--- Queued reference bindings ---\nface → Picture 1" in debug
        assert advanced.execute("space", prompts).result[0] == advanced.execute("space", prompts).result[2]
        section_rules = json.dumps([
            {"find": "SECTION {n}", "replace": "SECTION {n}"},
            {"find": "Section {a}", "replace": "Part {a} ({n})"},
        ])
        sections = {
            "prompt_1": "SECTION {n} <FACE_REF>",
            "prompt_2": "SECTION {n} hands",
            "prompt_4": "Main prompt",
            "prompt_7": "SECTION {n} Section {a} <BODY_REF>",
        }
        raw, _, resolved = advanced.execute(
            "newline", sections, disabled_slots='["prompt_2"]', section_rules=section_rules,
            reference_bindings='{"<FACE_REF>":"<Picture 1>","<BODY_REF>":"<Picture 3>"}',
        ).result
        assert raw == "SECTION 1 <FACE_REF>\n\nMain prompt\n\nSECTION 2 Part B (2) <BODY_REF>"
        assert resolved.endswith("SECTION 2 Part B (2) <Picture 3>")
        raw, _, resolved = advanced.execute(
            "space", {**sections, "prompt_7": "SECTION {n} <BODY_REF> <FACE_REF>"},
            disabled_slots='["prompt_2"]', section_rules=section_rules,
            text_options='{"order":["prompt_7","prompt_2","prompt_7","prompt_1"]}',
            reference_bindings='{"<FACE_REF>":"<Picture 1>","<BODY_REF>":"<Picture 3>"}',
        ).result
        assert raw == "SECTION 1 <BODY_REF> <FACE_REF> SECTION 2 <FACE_REF> Main prompt"
        assert resolved == "SECTION 1 <Picture 3> <Picture 1> SECTION 2 <Picture 1> Main prompt"
        letter_sections = {f"prompt_{number}": "Section {a}" for number in range(1, 28)}
        assert advanced.execute("newline", letter_sections, section_rules=section_rules).result[0].endswith("Part AA (27)")
        aliased_rules = json.dumps([
            {"find": "SECTION_{n}_FACE", "replace": "SECTION {n}", "alias": "{{section:face}}"},
            {"find": "SECTION_{n}_HANDS", "replace": "Part {a}", "alias": "{{section:hands}}"},
        ])
        alias_sections = {
            "prompt_1": "SECTION_{n}_FACE <FACE_REF>",
            "prompt_5": "SECTION_{n}_HANDS Hands",
            "prompt_7": "Follow {{section:hands}} and {{section:face}}.",
        }
        alias_inputs = {"section_rules": aliased_rules,
                        "reference_bindings": '{"<FACE_REF>":"<Picture 1>"}'}
        raw, _, resolved = advanced.execute("newline", alias_sections, **alias_inputs).result
        assert raw.endswith("Follow Part B and SECTION 1.")
        assert resolved == raw.replace("<FACE_REF>", "<Picture 1>")
        hands_only = {**alias_sections, "prompt_7": "Follow {{section:hands}}."}
        assert advanced.execute("newline", hands_only, disabled_slots='["prompt_1"]',
                                **alias_inputs).result[0].endswith("Follow Part A.")
        raw, debug, resolved = advanced.execute("newline", alias_sections, disabled_slots='["prompt_5"]',
                                                **alias_inputs).result
        assert raw.endswith("Follow {{section:hands}} and SECTION 1.")
        assert resolved.endswith("Follow {{section:hands}} and SECTION 1.")
        assert "Alias {{section:hands}} has no matching enabled text." in debug
        raw, debug, _ = advanced.execute(
            "newline", {**alias_sections, "prompt_2": "SECTION_{n}_FACE"}, **alias_inputs,
        ).result
        assert raw.endswith("Follow Part C and {{section:face}}.")
        assert "Alias {{section:face}} has multiple values." in debug
        unresolved = "<HAND_REF> <HAND_REF> <MISSING_REF> {{section:missing}}"
        raw, debug, resolved = advanced.execute(
            "space", {"prompt_1": unresolved}, reference_bindings='{"<HAND_REF>":null}',
        ).result
        assert raw == resolved == unresolved
        assert debug.count("Reference <HAND_REF> has no enabled reference.") == 1
        assert "Reference <MISSING_REF> is undefined." in debug
        assert "Alias {{section:missing}} is undefined." in debug
        text_options = json.dumps({
            "autoAdd": [
                {"section": "prompt_1", "text": "{{heading}}\nCamera:", "delimiter": "newline"},
                {"section": "prompt_2", "text": "Style: ", "delimiter": "none"},
                {"section": "prompt_4", "text": "Disabled prefix", "delimiter": "newline"},
            ],
            "expanders": [
                {"key": "{{heading}}", "value": "SECTION {n}"},
                {"key": "{{style}}", "value": "Neutral light\nMatch <FACE_REF>."},
            ],
        })
        raw, _, resolved = advanced.execute(
            "newline", {"prompt_1": "50 mm", "prompt_2": "{{style}}", "prompt_4": ""},
            disabled_slots='["prompt_4"]', section_rules=section_rules,
            reference_bindings='{"<FACE_REF>":"<Picture 1>"}', text_options=text_options,
        ).result
        assert raw == "SECTION 1\nCamera:\n50 mm\n\nStyle: Neutral light\nMatch <FACE_REF>."
        assert resolved == raw.replace("<FACE_REF>", "<Picture 1>")
        external_options = json.dumps({
            "externals": [{"key": "<SCENE>", "value": "{{heading}} <FACE_REF>"},
                          {"key": "<EMPTY>", "value": ""}],
            "expanders": [{"key": "{{heading}}", "value": "SECTION {n}"},
                          {"key": "<EMPTY>", "value": "local"}],
        })
        raw, _, resolved = advanced.execute(
            "space", {"prompt_1": "<SCENE><EMPTY>"}, text_options=external_options,
            section_rules=section_rules, reference_bindings='{"<FACE_REF>":"<Picture 1>"}',
        ).result
        assert raw == "SECTION 1 <FACE_REF>"
        assert resolved == "SECTION 1 <Picture 1>"
        static_rule = '[{"find":"FACE_LABEL","replace":"Face Identity","alias":"[[face]]"}]'
        assert advanced.execute("space", {"prompt_1":"FACE_LABEL", "prompt_2":"FACE_LABEL [[face]]"},
                                section_rules=static_rule).result[0] == "Face Identity Face Identity Face Identity"
        resolver = module.NODE_CLASS_MAPPINGS["WorkflowXResolveAssemblerReferences"]
        assert resolver.execute("<FACE_REF> and <OTHER_REF>", '{"<FACE_REF>":"<Picture 1>"}').result == (
            "<Picture 1> and <OTHER_REF>",
        )
        assert resolver.execute("<HAND_REF>", '{"<HAND_REF>":null}').result == ("<HAND_REF>",)
    voice = module.NODE_CLASS_MAPPINGS["WorkflowX_VoiceChangerX"]
    assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowX_VoiceChangerX"] == "Voice ChangerX"
    assert voice.CATEGORY == "WorkflowX/Audio"
    assert voice.RETURN_TYPES == ("AUDIO",)
    assert voice.INPUT_TYPES()["required"]["source_audio"][0] == "AUDIO"
    assert voice.INPUT_TYPES()["optional"]["reference_audio"][0] == "AUDIO"
    assert "KVGC_GroupConfigurator" in module.NODE_CLASS_MAPPINGS
    assert "KVGC_ConfigSelectorAdvanced" in module.NODE_CLASS_MAPPINGS
    assert "KVGC_ConfigSelectorX" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["KVGC_ConfigSelectorX"] == "Config SelectorX"
    assert "KVGC_UnloadModelsByType" in module.NODE_CLASS_MAPPINGS
    assert "KVGC_LoraX" in module.NODE_CLASS_MAPPINGS
    assert "KVGC_LoadLoraPickerX" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["KVGC_LoadLoraPickerX"] == "Load Lora PickerX"
    assert "KVGC_LoadDiffusionModelX" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["KVGC_LoadDiffusionModelX"] == "Load Diffusion Model X"
    assert "FluxVisualJsonBuilder" in module.NODE_CLASS_MAPPINGS
    assert "FluxTemplateRandomizer" in module.NODE_CLASS_MAPPINGS
    assert "AFJPromptTemplateImporter" in module.NODE_CLASS_MAPPINGS
    assert "LLMToJsonX" not in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["FluxVisualJsonBuilder"] == "JsonX - Visual Builder"
    assert module.NODE_DISPLAY_NAME_MAPPINGS["FluxTemplateRandomizer"] == "JsonX - Template Randomizer"
    assert module.NODE_DISPLAY_NAME_MAPPINGS["AFJPromptTemplateImporter"] == "JsonX - Prompt Template Importer"
    for node_id in ("FluxVisualJsonBuilder", "FluxTemplateRandomizer", "AFJPromptTemplateImporter"):
        assert module.NODE_CLASS_MAPPINGS[node_id].CATEGORY == "WorkflowX/Prompting/JsonX"
    assert "UnifiedAutoprompterX" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["UnifiedAutoprompterX"] == "Unified Autoprompter X"
    assert "AnythingCropForSwap" in module.NODE_CLASS_MAPPINGS
    assert "AnythingStitch" in module.NODE_CLASS_MAPPINGS
    assert "NanoBanana_Gemini_2_5_Flash_V2" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["AnythingCropForSwap"] == "Anything Crop (for Swap)"
    assert module.NODE_DISPLAY_NAME_MAPPINGS["AnythingStitch"] == "Anything Stitch"
    assert module.NODE_DISPLAY_NAME_MAPPINGS["NanoBanana_Gemini_2_5_Flash_V2"] == "NanoBanana Full API"
    assert module.NODE_CLASS_MAPPINGS["AnythingCropForSwap"].CATEGORY == "WorkflowX/Anything Swap"
    assert module.NODE_CLASS_MAPPINGS["AnythingStitch"].CATEGORY == "WorkflowX/Anything Swap"
    assert module.NODE_CLASS_MAPPINGS["NanoBanana_Gemini_2_5_Flash_V2"].CATEGORY == "WorkflowX/API"
    assert "WorkflowX_KieImageAPI" in module.NODE_CLASS_MAPPINGS
    assert "WorkflowX_AtlasImageAPI" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowX_KieImageAPI"] == "Kie Image API X"
    assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowX_AtlasImageAPI"] == "Atlas Image API X"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_KieImageAPI"].CATEGORY == "WorkflowX/API"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_AtlasImageAPI"].CATEGORY == "WorkflowX/API"
    assert "WorkflowX_LoadImageX" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowX_LoadImageX"] == "Load ImageX"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_LoadImageX"].CATEGORY == "WorkflowX/Image Loader"
    assert "WorkflowX_LoadImageXAdv" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowX_LoadImageXAdv"] == "Load ImageX Adv"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_LoadImageXAdv"].RETURN_TYPES == ("IMAGE", "MASK", "MASK", "INT", "INT")
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_ImageXSource"].RETURN_TYPES == ("IMAGE",)
    assert "WorkflowX_LoadVideoXAdv" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowX_LoadVideoXAdv"] == "Load VideoX Adv"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_LoadVideoXAdv"].CATEGORY == "WorkflowX/Video"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_LoadVideoXAdv"].RETURN_TYPES == ("VIDEO", "IMAGE", "AUDIO", "INT", "INT")
    assert "WorkflowX_LoadAudioX" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowX_LoadAudioX"] == "Load AudioX"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_LoadAudioX"].CATEGORY == "WorkflowX/Audio"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_LoadAudioX"].RETURN_TYPES == ("AUDIO", "STRING")
    assert "WorkflowX_PreviewVideoX" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowX_PreviewVideoX"] == "Preview Video X"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_PreviewVideoX"].CATEGORY == "WorkflowX/Video"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_PreviewVideoX"].RETURN_TYPES == ("VIDEO", "VHS_FILENAMES")
    assert "WorkflowX_SaveVideoX" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowX_SaveVideoX"] == "Save Video X"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_SaveVideoX"].CATEGORY == "WorkflowX/Video"
    assert "WorkflowX_ImageProcessorX" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowX_ImageProcessorX"] == "Image ProcessorX"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_ImageProcessorX"].RETURN_TYPES == ("IMAGE",)
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_ImageProcessorX"].CATEGORY == "WorkflowX/Image Compare"
    assert "WorkflowX_Downloader" in module.NODE_CLASS_MAPPINGS
    assert module.NODE_DISPLAY_NAME_MAPPINGS["WorkflowX_Downloader"] == "WorkflowX Downloader"
    assert module.NODE_CLASS_MAPPINGS["WorkflowX_Downloader"].CATEGORY == "WorkflowX/Utilities"
    assert module.WEB_DIRECTORY == "./web/js"


@pytest.mark.parametrize(
    "concept,custom,checkpoint,detector,expected_query",
    [
        ("Skin", "", "Auto", "internal:ultralytics/segm/skin_yolov8m-seg_400.pt", None),
        ("Skin", "", "sam3.1.safetensors", None, "exposed human skin"),
        ("Custom", "  eyeglasses  ", "Auto", None, "eyeglasses"),
    ],
)
def test_retain_x_protects_detected_regions(monkeypatch, concept, custom, checkpoint, detector, expected_query):
    package = _load_package()
    retain = sys.modules[f"{package.__name__}.retain_x"]
    node = package.NODE_CLASS_MAPPINGS["WorkflowX_RetainX"]()
    monkeypatch.setattr(retain, "find_segmenter", lambda _: detector)
    monkeypatch.setattr(retain, "sam3_models", lambda: ["sam3.1.safetensors"])

    first = np.zeros((32, 48), dtype=np.float32)
    second = first.copy()
    first[8, 8] = 1
    second[16, 24] = 1
    calls = []

    def yolo(_frame, model, confidence):
        calls.append((model, confidence))
        return [first, second]

    def sam(_frame, query, model, confidence):
        calls.append((model, confidence, query))
        return [first, second]

    monkeypatch.setattr(retain, "yolo_segments", yolo)
    monkeypatch.setattr(retain, "sam3_segments", sam)
    latent = {"samples": torch.zeros((1, 4, 4, 6))}
    result, mask = node.protect(
        torch.zeros((1, 32, 48, 3)), latent, concept, custom, checkpoint,
        confidence=.65, margin=0, feather=3,
    )
    expected = (detector, .65) if detector else ("sam3.1.safetensors", .65, expected_query)
    assert calls == [expected]
    assert mask[0, 8, 8] == mask[0, 16, 24] == 1
    assert 0 < mask[0, 8, 9] < 1
    assert result["noise_mask"][0, 0, 1, 1] == result["noise_mask"][0, 0, 2, 3] == 0
    assert result["noise_mask"][0, 0, 3, 5] == 1
    assert "noise_mask" not in latent


def test_retain_x_head_includes_hair(monkeypatch):
    package = _load_package()
    retain = sys.modules[f"{package.__name__}.retain_x"]
    head = np.zeros((32, 32), dtype=np.float32)
    hair = head.copy()
    face = head.copy()
    head[8:16, 8:16] = 1
    hair[8:24, 16:24] = 1
    face[16:24, 8:16] = 1
    monkeypatch.setattr(retain, "find_segmenter", lambda concept: "hair_model" if concept == "Hair" else None)
    monkeypatch.setattr(retain, "sam3_models", lambda: ["sam3.1.safetensors"])
    monkeypatch.setattr(retain, "sam3_segments", lambda *_args: [head])
    monkeypatch.setattr(retain, "yolo_segments", lambda *_args: [hair])

    def paint_face(_frame, mask, _margin, _feather):
        mask[16:24, 8:16] = 1
        return True

    monkeypatch.setattr(retain, "paint_faces", paint_face)
    latent = {"samples": torch.zeros((1, 4, 4, 4))}
    _, mask = retain.RetainX().protect(torch.zeros((1, 32, 32, 3)), latent, concept="Head", feather=0)
    np.testing.assert_equal(mask[0].numpy(), np.maximum.reduce([head, hair, face]))


def test_standalone_llm_to_jsonx_is_removed_while_unified_jsonx_remains():
    removed = (
        ROOT / "web" / "js" / "llm_to_jsonx.js",
        ROOT / "afj_awesome_flex_json_v2" / "visual_builder" / "jsonx_llm.py",
        ROOT / "afj_awesome_flex_json_v2" / "visual_builder" / "jsonx_backends" / "__init__.py",
        ROOT / "afj_awesome_flex_json_v2" / "visual_builder" / "jsonx_backends" / "runtime.py",
    )
    assert all(not path.exists() for path in removed)

    visual_api = (ROOT / "afj_awesome_flex_json_v2" / "visual_builder" / "api.py").read_text(encoding="utf-8")
    assert "/workflowx/jsonx/" not in visual_api
    assert (ROOT / "unified_autoprompter" / "jsonx_profile" / "engine.py").is_file()
    assert (ROOT / "web" / "js" / "unified_autoprompter.js").is_file()
    assert (ROOT / "unified_autoprompter" / "reference" / "current_use" / "JsonX" / "manifest.json").is_file()


def test_save_video_x_exposes_predictable_crf_controls():
    module = _load_package()
    inputs = module.NODE_CLASS_MAPPINGS["WorkflowX_SaveVideoX"].INPUT_TYPES()
    required = inputs["required"]

    assert required["format"][0] == ["video/av1-webm", "video/h264-mp4", "video/h265-mp4"]
    assert required["format"][1]["default"] == "video/h264-mp4"
    assert required["crf_quality"][0] == (
        "Draft (CRF 30)",
        "Standard (CRF 23)",
        "Good (CRF 20)",
        "High (CRF 18)",
        "Very High (CRF 16)",
        "Ultra (CRF 14)",
        "Near Lossless (CRF 12)",
        "Archival (CRF 10)",
        "Master (CRF 8)",
        "Lossless",
    )
    assert required["pixel_format"][0] == ("yuv420p (8-bit)", "yuv420p10le (10-bit)")
    assert required["color_range"][0] == ("Auto (format default)", "Full / pc", "Limited / tv")
    assert required["audio_bitrate"][0] == (
        "Source/default",
        "96k",
        "128k",
        "160k",
        "192k",
        "256k",
        "320k",
    )
    assert "crf" not in required
    assert "bitrate" not in required
    assert "pix_fmt" not in required
    assert "loop_count" not in required
    assert "pingpong" not in required
    assert "meta_batch" not in inputs["optional"]


def test_lorax_route_helpers_build_canonical_entries_and_token_search():
    module = _load_package()

    class FolderPaths:
        @staticmethod
        def get_filename_list(folder_name):
            assert folder_name == "loras"
            return [
                "SDXL 1.0/concept/Pussy_Lily_v5_XL.safetensors",
                "Flux.2 Klein 9B/style/Example.safetensors",
                "ZImageTurbo/concept/pussy_floss.safetensors",
            ]

        @staticmethod
        def get_full_path(folder_name, filename):
            return f"D:/ComfyUI/models/{folder_name}/{filename}"

    entries = module._build_lorax_lora_entries(FolderPaths)
    assert entries[1]["load_name"] == "SDXL 1.0/concept/Pussy_Lily_v5_XL.safetensors"
    assert entries[1]["folder"] == "SDXL 1.0/concept"
    assert entries[1]["file_stem"] == "Pussy_Lily_v5_XL"
    assert entries[1]["full_path"].endswith("/SDXL 1.0/concept/Pussy_Lily_v5_XL.safetensors")

    first_query = module._build_lorax_lora_entries(FolderPaths, "pussy sdxl")
    second_query = module._build_lorax_lora_entries(FolderPaths, "sdxl pussy")
    assert [entry["load_name"] for entry in first_query] == [
        "SDXL 1.0/concept/Pussy_Lily_v5_XL.safetensors"
    ]
    assert first_query == second_query
    assert module._build_lorax_lora_entries(FolderPaths, "pussy flux") == []
    assert module._build_lorax_lora_entries(FolderPaths, "pussy sdxl zimage") == []


def test_lorax_hash_identity_is_deterministic_validated_and_cache_aware():
    module = _load_package()
    module._WORKFLOWX_HASH_CACHE.clear()
    with tempfile.TemporaryDirectory() as directory:
        root = pathlib.Path(directory)
        lora_path = root / "folder" / "sample.safetensors"
        lora_path.parent.mkdir()
        lora_path.write_bytes(b"first-value")

        class FolderPaths:
            @staticmethod
            def get_full_path(folder_name, filename):
                assert folder_name == "loras"
                path = root / filename
                return str(path) if path.is_file() else None

        first = module._lorax_hash_load_name("folder/sample.safetensors", FolderPaths)
        assert first["sha256"] == hashlib.sha256(b"first-value").hexdigest()
        assert first["file_size"] == len(b"first-value")
        assert module._lorax_hash_load_name("folder/sample.safetensors", FolderPaths) == first

        previous_mtime = lora_path.stat().st_mtime_ns
        lora_path.write_bytes(b"other-value")
        os.utime(lora_path, ns=(previous_mtime + 10_000_000, previous_mtime + 10_000_000))
        second = module._lorax_hash_load_name("folder/sample.safetensors", FolderPaths)
        assert second["sha256"] == hashlib.sha256(b"other-value").hexdigest()
        assert second["sha256"] != first["sha256"]

        try:
            module._lorax_hash_load_name("../sample.safetensors", FolderPaths)
        except ValueError:
            pass
        else:
            raise AssertionError("path traversal should be rejected")


def test_lorax_remap_handles_moves_mismatches_duplicates_and_legacy_rows():
    module = _load_package()
    module._WORKFLOWX_HASH_CACHE.clear()
    with tempfile.TemporaryDirectory() as directory:
        root = pathlib.Path(directory)
        files = {
            "A/duplicate.safetensors": b"original",
            "Z/duplicate.safetensors": b"original",
            "Current/replaced.safetensors": b"replacement",
            "Keep/original.safetensors": b"keep",
            "Legacy/present.safetensors": b"legacy",
        }
        for relative, content in files.items():
            path = root / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)

        class FolderPaths:
            @staticmethod
            def get_filename_list(folder_name):
                assert folder_name == "loras"
                return list(files)

            @staticmethod
            def get_full_path(folder_name, filename):
                assert folder_name == "loras"
                path = root / filename
                return str(path) if path.is_file() else None

        original_hash = hashlib.sha256(b"original").hexdigest()
        result = module._lorax_remap_items(
            [
                {
                    "row_id": "moved",
                    "load_name": "Old/missing.safetensors",
                    "sha256": original_hash,
                    "file_size": len(b"original"),
                },
                {
                    "row_id": "replaced",
                    "load_name": "Current/replaced.safetensors",
                    "sha256": original_hash,
                    "file_size": len(b"original"),
                },
                {
                    "row_id": "kept",
                    "load_name": "Keep/original.safetensors",
                    "sha256": hashlib.sha256(b"keep").hexdigest(),
                    "file_size": len(b"keep"),
                },
                {"row_id": "legacy", "load_name": "Legacy/present.safetensors"},
                {"row_id": "unresolved", "load_name": "Missing/no-hash.safetensors"},
                {
                    "row_id": "no-match",
                    "load_name": "Missing/removed.safetensors",
                    "sha256": hashlib.sha256(b"gone").hexdigest(),
                    "file_size": len(b"gone"),
                },
            ],
            FolderPaths,
        )
        by_id = {item["row_id"]: item for item in result["items"]}

        assert by_id["moved"]["status"] == "remapped"
        assert by_id["moved"]["entry"]["load_name"] == "A/duplicate.safetensors"
        assert by_id["moved"]["duplicate_count"] == 2
        assert by_id["replaced"]["status"] == "remapped"
        assert by_id["replaced"]["entry"]["load_name"] == "A/duplicate.safetensors"
        assert by_id["kept"]["status"] == "unchanged"
        assert by_id["kept"]["entry"]["load_name"] == "Keep/original.safetensors"
        assert by_id["legacy"]["status"] == "unchanged"
        assert by_id["legacy"]["entry"]["sha256"] == hashlib.sha256(b"legacy").hexdigest()
        assert by_id["unresolved"] == {
            "row_id": "unresolved",
            "status": "unresolved",
            "reason": "missing_hash",
        }
        assert by_id["no-match"] == {
            "row_id": "no-match",
            "status": "unresolved",
            "reason": "no_hash_match",
        }
        assert result["summary"] == {"remapped": 2, "unchanged": 2, "unresolved": 2, "duplicates": 2}


def test_load_diffusion_model_x_route_helpers_build_catalog_and_search():
    module = _load_package()
    with tempfile.TemporaryDirectory() as directory:
        model_path = pathlib.Path(directory) / "Flux" / "Example Model.safetensors"
        model_path.parent.mkdir()
        model_path.write_bytes(b"model-bytes")

        class FolderPaths:
            @staticmethod
            def get_filename_list(folder_name):
                assert folder_name == "diffusion_models"
                return ["ZImage/Other.gguf", "Flux/Example Model.safetensors"]

            @staticmethod
            def get_full_path(folder_name, filename):
                assert folder_name == "diffusion_models"
                return str(model_path) if filename == "Flux/Example Model.safetensors" else None

        entries = module._build_diffusion_model_entries(FolderPaths)
        assert [entry["load_name"] for entry in entries] == [
            "Flux/Example Model.safetensors",
            "ZImage/Other.gguf",
        ]
        assert entries[0]["folder"] == "Flux"
        assert entries[0]["display_name"] == "Example Model"
        assert entries[0]["file_size"] == len(b"model-bytes")
        assert entries[0]["sub_type"] == "diffusion_model"
        assert [entry["load_name"] for entry in module._build_diffusion_model_entries(FolderPaths, "flux example")] == [
            "Flux/Example Model.safetensors"
        ]
        assert module._build_diffusion_model_entries(FolderPaths, "missing") == []


def test_load_diffusion_model_x_hashes_and_remaps_canonical_models():
    module = _load_package()
    module._WORKFLOWX_HASH_CACHE.clear()
    with tempfile.TemporaryDirectory() as directory:
        root = pathlib.Path(directory)
        files = {
            "A/model.gguf": b"diffusion-model",
            "Z/model.gguf": b"diffusion-model",
            "Legacy/current.safetensors": b"legacy-model",
        }
        for relative, content in files.items():
            path = root / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(content)

        class FolderPaths:
            @staticmethod
            def get_filename_list(folder_name):
                assert folder_name == "diffusion_models"
                return list(files)

            @staticmethod
            def get_full_path(folder_name, filename):
                assert folder_name == "diffusion_models"
                path = root / filename
                return str(path) if path.is_file() else None

        identity = module._hash_diffusion_model_load_name("A/model.gguf", FolderPaths)
        model_hash = hashlib.sha256(b"diffusion-model").hexdigest()
        assert identity["sha256"] == model_hash
        assert identity["file_size"] == len(b"diffusion-model")

        result = module._remap_diffusion_model_items(
            [
                {
                    "row_id": "moved",
                    "load_name": "Old/model.gguf",
                    "sha256": model_hash,
                    "file_size": len(b"diffusion-model"),
                },
                {"row_id": "legacy", "load_name": "Legacy/current.safetensors"},
                {"row_id": "missing", "load_name": "Missing/no-hash.safetensors"},
            ],
            FolderPaths,
        )
        by_id = {item["row_id"]: item for item in result["items"]}
        assert by_id["moved"]["status"] == "remapped"
        assert by_id["moved"]["entry"]["load_name"] == "A/model.gguf"
        assert by_id["moved"]["duplicate_count"] == 2
        assert by_id["legacy"]["status"] == "unchanged"
        assert by_id["legacy"]["entry"]["sha256"] == hashlib.sha256(b"legacy-model").hexdigest()
        assert by_id["missing"]["reason"] == "missing_hash"

        try:
            module._hash_diffusion_model_load_name("../model.gguf", FolderPaths)
        except ValueError:
            pass
        else:
            raise AssertionError("path traversal should be rejected")


def test_xflows_hidden_auto_tags_survive_metadata_merge():
    module = _load_package()
    xflows = sys.modules[f"{module.__name__}.xflows_manager"]
    merged = xflows._merge_entry_with_record(
        {"path": "example.json", "auto_tags": ["controlnet", "lora", "Flux"]},
        {
            "manual_tags": ["custom", "Flux"],
            "hidden_auto_tags": ["controlnet", "missing"],
            "favorite": True,
            "run_count": 4,
        },
    )

    assert merged["manual_tags"] == ["custom", "Flux"]
    assert merged["hidden_auto_tags"] == ["controlnet"]
    assert "controlnet" not in merged["all_tags"]
    assert "lora" in merged["all_tags"]
    assert "Flux" in merged["all_tags"]
    assert merged["favorite"] is True
    assert merged["run_count"] == 4


def test_xflows_move_preserves_metadata_and_returns_workflow():
    module = _load_package()
    xflows = sys.modules[f"{module.__name__}.xflows_manager"]
    assert xflows._user_root().name == "disposable-profile"
    try:
        workflow_root = xflows._workflow_root()
        (workflow_root / "folder").mkdir(parents=True, exist_ok=True)
        (workflow_root / "target").mkdir(parents=True, exist_ok=True)
        (workflow_root / "folder" / "sample.json").write_text(
            '{"nodes":[{"id":1,"type":"KSampler"}],"links":[]}',
            encoding="utf-8",
        )
        xflows._save_metadata({
            "workflows": {
                "folder/sample.json": {
                    "favorite": True,
                    "manual_tags": ["keep"],
                    "run_count": 7,
                    "last_run_at": 123,
                }
            }
        })

        result = xflows._move_workflow_file("folder/sample.json", "target")
        metadata = xflows._load_metadata()["workflows"]

        assert result["ok"] is True
        assert result["old_path"] == "folder/sample.json"
        assert result["path"] == "target/sample.json"
        assert result["workflow"]["path"] == "target/sample.json"
        assert not (workflow_root / "folder" / "sample.json").exists()
        assert (workflow_root / "target" / "sample.json").exists()
        assert "folder/sample.json" not in metadata
        assert metadata["target/sample.json"]["favorite"] is True
        assert metadata["target/sample.json"]["manual_tags"] == ["keep"]
        assert metadata["target/sample.json"]["run_count"] == 7
    finally:
        assert xflows._user_root().name == "disposable-profile"


def test_xflows_move_routes_return_paths_folders_and_batch_results():
    module = _load_package()
    xflows = sys.modules[f"{module.__name__}.xflows_manager"]

    class Request:
        def __init__(self, body):
            self._body = body

        async def json(self):
            return self._body

    assert xflows._user_root().name == "disposable-profile"
    try:
        workflow_root = xflows._workflow_root()
        (workflow_root / "source").mkdir(parents=True, exist_ok=True)
        (workflow_root / "target").mkdir(parents=True, exist_ok=True)
        (workflow_root / "source" / "single.json").write_text(
            '{"nodes":[{"id":1,"type":"KSampler"}],"links":[]}',
            encoding="utf-8",
        )
        (workflow_root / "a.json").write_text('{"nodes":[],"links":[]}', encoding="utf-8")
        (workflow_root / "source" / "b.json").write_text('{"nodes":[],"links":[]}', encoding="utf-8")

        single = asyncio.run(xflows.move_workflow(Request({"path": "source/single.json", "folder": "target"})))
        assert single["status"] == 200
        assert single["data"]["old_path"] == "source/single.json"
        assert single["data"]["path"] == "target/single.json"
        assert "target" in single["data"]["folders"]
        assert single["data"]["workflow"]["path"] == "target/single.json"

        batch = asyncio.run(xflows.move_workflows_batch(Request({
            "paths": ["a.json", "source/b.json", "missing.json"],
            "folder": "target",
        })))
        assert batch["status"] == 200
        assert batch["data"]["ok"] is False
        assert batch["data"]["moved_count"] == 2
        assert batch["data"]["failed_count"] == 1
        assert [result["ok"] for result in batch["data"]["results"]] == [True, True, False]
        assert "target" in batch["data"]["folders"]
    finally:
        assert xflows._user_root().name == "disposable-profile"


def test_xflows_batch_move_preserves_metadata_collisions_and_failures():
    module = _load_package()
    xflows = sys.modules[f"{module.__name__}.xflows_manager"]
    assert xflows._user_root().name == "disposable-profile"
    try:
        workflow_root = xflows._workflow_root()
        workflow_root.mkdir(parents=True, exist_ok=True)
        (workflow_root / "folder").mkdir(parents=True, exist_ok=True)
        (workflow_root / "target").mkdir(parents=True, exist_ok=True)
        workflow_bytes = b'{"nodes":[{"id":1,"type":"KSampler"}],"links":[]}'
        (workflow_root / "a.json").write_bytes(workflow_bytes)
        (workflow_root / "folder" / "b.json").write_bytes(workflow_bytes)
        (workflow_root / "target" / "a.json").write_bytes(workflow_bytes)
        xflows._save_metadata({
            "workflows": {
                "a.json": {"run_count": 2, "manual_tags": ["root"]},
                "folder/b.json": {"run_count": 5, "favorite": True},
            }
        })

        metadata = xflows._load_metadata()
        model_index = xflows._build_model_index()
        results = []
        for raw_path in ["a.json", "folder/b.json", "missing.json"]:
            try:
                result = xflows._move_workflow_file(
                    raw_path,
                    "target",
                    metadata=metadata,
                    model_index=model_index,
                    save_metadata=False,
                )
            except ValueError as exc:
                result = {"ok": False, "path": raw_path, "error": str(exc)}
            results.append(result)
        xflows._save_metadata(metadata)

        assert [result["ok"] for result in results] == [True, True, False]
        assert results[0]["path"] == "target/a (2).json"
        assert results[1]["path"] == "target/b.json"
        assert results[2]["error"] == "workflow not found"
        saved = xflows._load_metadata()["workflows"]
        assert "a.json" not in saved
        assert "folder/b.json" not in saved
        assert saved["target/a (2).json"]["run_count"] == 2
        assert saved["target/a (2).json"]["manual_tags"] == ["root"]
        assert saved["target/b.json"]["run_count"] == 5
        assert saved["target/b.json"]["favorite"] is True
        assert (workflow_root / "target" / "a.json").exists()
        assert (workflow_root / "target" / "a (2).json").exists()
        assert (workflow_root / "target" / "b.json").exists()
    finally:
        assert xflows._user_root().name == "disposable-profile"


def test_xflows_deeper_duplicate_groups_compare_names_nodes_and_values():
    module = _load_package()
    xflows = sys.modules[f"{module.__name__}.xflows_manager"]
    assert xflows._user_root().name == "disposable-profile"

    def workflow(seed, prompt, node_ids, layout):
        link_id = node_ids[0] + node_ids[1]
        return {
            "nodes": [
                {
                    "id": node_ids[0],
                    "type": "KSampler",
                    "pos": [layout, layout + 1],
                    "size": [300 + layout, 200 + layout],
                    "flags": {"collapsed": bool(layout % 2)},
                    "widgets_values": [seed, prompt],
                    "inputs": [
                        {"name": "model", "type": "MODEL", "link": link_id},
                        {"name": "positive", "type": "STRING", "value": prompt},
                    ],
                    "outputs": [{"name": "LATENT", "type": "LATENT", "links": [link_id]}],
                },
                {
                    "id": node_ids[1],
                    "type": "SaveImage",
                    "pos": [layout + 2, layout + 3],
                    "widgets_values": ["out"],
                    "inputs": [{"name": "images", "type": "IMAGE", "link": link_id}],
                },
            ],
            "links": [[link_id, node_ids[0], 0, node_ids[1], 0, "LATENT"]],
        }

    try:
        workflow_root = xflows._workflow_root()
        (workflow_root / "one").mkdir(parents=True, exist_ok=True)
        (workflow_root / "two").mkdir(parents=True, exist_ok=True)
        files = {
            "one/Flow.json": workflow(1, "cat", (10, 20), 1),
            "two/flow.json": workflow(2, "dog", (101, 201), 8),
            "one/alpha.json": workflow(7, "same", (30, 40), 3),
            "two/beta.json": workflow(7, "same", (301, 401), 9),
        }
        for rel, data in files.items():
            path = workflow_root / rel
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(data), encoding="utf-8")

        model_index = xflows._build_model_index()
        entries = [
            xflows._entry_from_file(workflow_root / rel, model_index)
            for rel in sorted(files)
        ]
        by_path = {entry["path"]: entry for entry in entries}

        assert len({entry["node_signature"] for entry in entries}) == 1
        assert by_path["one/alpha.json"]["value_signature"] == by_path["two/beta.json"]["value_signature"]
        assert by_path["one/Flow.json"]["value_signature"] != by_path["two/flow.json"]["value_signature"]

        name_groups = xflows._same_name_node_groups(entries)
        assert len(name_groups) == 1
        assert name_groups[0]["name_key"] == "flow"
        assert {workflow["path"] for workflow in name_groups[0]["workflows"]} == {"one/Flow.json", "two/flow.json"}

        same_value_groups = xflows._same_node_value_groups(entries)
        assert any(
            {workflow["path"] for workflow in group["workflows"]} == {"one/alpha.json", "two/beta.json"}
            for group in same_value_groups
        )

        changed_value_groups = xflows._same_node_changed_value_groups(entries)
        assert len(changed_value_groups) == 1
        assert changed_value_groups[0]["count"] == 4
        assert changed_value_groups[0]["value_variant_count"] == 3

        response = asyncio.run(xflows.duplicates(None))
        assert response["status"] == 200
        assert set(response["data"]) >= {
            "same_name_nodes",
            "same_nodes_values",
            "same_nodes_changed_values",
            "generated_at",
        }
        assert response["data"]["same_name_nodes"][0]["name_key"] == "flow"
    finally:
        assert xflows._user_root().name == "disposable-profile"


def test_xflows_library_storage_helpers_roundtrip():
    module = _load_package()
    xflows = sys.modules[f"{module.__name__}.xflows_manager"]
    assert xflows._user_root().name == "disposable-profile"
    try:
        prompt = xflows._upsert_prompt({
            "title": "Portrait prompt",
            "text": "cinematic portrait",
            "tags": ["portrait", "quality"],
        })
        assert prompt["id"].startswith("prompt_")
        assert prompt["title"] == "Portrait prompt"
        assert prompt["tags"] == ["portrait", "quality"]
        assert xflows._touch_prompt(prompt["id"])["use_count"] == 1

        category = xflows._upsert_preset_category({"name": "lighting"})
        snippet = xflows._upsert_preset_snippet(category["id"], {"text": "soft rim light"})
        assert snippet["id"].startswith("snippet_")
        assert xflows._touch_preset_snippet(category["id"], snippet["id"])["use_count"] == 1

        snip = xflows._upsert_node_snip({
            "title": "Sampler chain",
            "type": "group",
            "tags": ["sampler"],
            "payload": {
                "type": "group",
                "nodes": [{"id": 1, "type": "KSampler", "widgets_values": [20]}],
                "links": [],
            },
        })
        assert snip["id"].startswith("snip_")
        assert snip["type"] == "group"
        assert xflows._touch_node_snip(snip["id"])["use_count"] == 1

        assert xflows._delete_prompt(prompt["id"]) is True
        assert xflows._delete_preset_snippet(category["id"], snippet["id"]) is True
        assert xflows._delete_preset_category(category["id"]) is True
        assert xflows._delete_node_snip(snip["id"]) is True
    finally:
        assert xflows._user_root().name == "disposable-profile"


def test_xflows_export_import_roundtrip_with_backup_and_safe_zip():
    module = _load_package()
    xflows = sys.modules[f"{module.__name__}.xflows_manager"]
    assert xflows._user_root().name == "disposable-profile"
    try:
        workflow_root = xflows._workflow_root()
        workflow_root.mkdir(parents=True, exist_ok=True)
        (workflow_root / "folder").mkdir(parents=True, exist_ok=True)
        original_workflow = b'{"nodes":[{"id":1,"type":"KSampler","pos":[1,2],"size":[3,4]}],"links":[]}'
        (workflow_root / "folder" / "sample.json").write_bytes(original_workflow)
        (workflow_root / ".index.json").write_text("{}", encoding="utf-8")
        xflows._save_metadata({"workflows": {"folder/sample.json": {"run_count": 7, "manual_tags": ["keep"]}}})
        xflows._save_library("prompts", {"prompts": [{"id": "prompt_1", "title": "A", "text": "B"}]})
        xflows._save_library("presets", {"categories": [{"id": "cat_1", "name": "quality", "snippets": []}]})
        xflows._save_library("node_snips", {"snips": [{"id": "snip_1", "title": "Node", "payload": {}}]})

        files = xflows._export_files({"workflows", "metadata", "prompts", "presets", "node_snips"})
        file_names = {file["name"] for file in files}
        assert "workflowx_workflows.zip" in file_names
        assert "workflowx_manifest.json" in file_names

        workflow_zip = next(file for file in files if file["name"] == "workflowx_workflows.zip")
        with zipfile.ZipFile(io.BytesIO(base64.b64decode(workflow_zip["content"])), "r") as archive:
            assert "folder/sample.json" in archive.namelist()
            assert ".index.json" not in archive.namelist()

        (workflow_root / "folder" / "sample.json").write_bytes(b'{"changed": true}')
        xflows._save_library("prompts", {"prompts": []})
        decoded = xflows._decode_import_files(files)
        bundle = xflows._validate_import_bundle(decoded, {"workflows", "metadata", "prompts", "presets", "node_snips"})
        result = xflows._apply_import_bundle({"workflows", "metadata", "prompts", "presets", "node_snips"}, bundle)

        assert (workflow_root / "folder" / "sample.json").read_bytes() == original_workflow
        assert xflows._load_library("prompts")["prompts"][0]["id"] == "prompt_1"
        assert pathlib.Path(result["backup_path"]).exists()
        assert (pathlib.Path(result["backup_path"]) / "workflows" / "folder" / "sample.json").exists()
    finally:
        assert xflows._user_root().name == "disposable-profile"


def test_xflows_import_rejects_zip_path_traversal():
    module = _load_package()
    xflows = sys.modules[f"{module.__name__}.xflows_manager"]
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("../escape.json", "{}")

    try:
        xflows._validate_workflow_zip(buffer.getvalue())
    except ValueError as exc:
        assert "unsafe workflow path" in str(exc)
    else:
        raise AssertionError("unsafe zip path was accepted")


if __name__ == "__main__":
    tests = [
        (name, value)
        for name, value in sorted(globals().items())
        if name.startswith("test_") and callable(value)
    ]
    for name, test in tests:
        test()
        print(f"PASS {name}")
