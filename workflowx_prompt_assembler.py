import json
import logging
import re

from comfy_api.latest import io


SEPARATORS = {
    "comma + space": ", ",
    "newline": "\n\n",
    "space": " ",
    "period + space": ". ",
}
PROMPT_SLOTS = [f"prompt_{index}" for index in range(1, 101)]
logger = logging.getLogger(__name__)


def disabled_prompt_names(raw):
    try:
        names = json.loads(raw)
    except (TypeError, ValueError):
        return set()
    return {name for name in names if isinstance(name, str)} if isinstance(names, list) else set()


class PromptAssemblerX(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        prompt = io.String.Input("prompt", optional=True, force_input=True, lazy=True)
        slots = io.Autogrow.TemplateNames(prompt, names=PROMPT_SLOTS, min=0)
        return io.Schema(
            node_id="WorkflowXPromptAssemblerX",
            display_name="Prompt AssemblerX",
            category="WorkflowX/Prompting",
            description="Assemble enabled prompt fragments in input order.",
            inputs=[
                io.Combo.Input("separator", options=[*SEPARATORS, "custom"], default="comma + space"),
                io.String.Input("custom_separator", default=", ", optional=True),
                io.String.Input("disabled_slots", default="[]", optional=True, socketless=True),
                io.Autogrow.Input("prompts", slots),
            ],
            outputs=[
                io.String.Output(display_name="assembled_prompt"),
                io.String.Output(display_name="debug_info"),
            ],
        )

    @classmethod
    def check_lazy_status(cls, separator, prompts, custom_separator=", ", disabled_slots="[]"):
        if not isinstance(prompts, dict):
            return []
        disabled = disabled_prompt_names(disabled_slots)
        return [f"prompts.{name}" for name in prompts if name not in disabled]

    @classmethod
    def execute(cls, separator, prompts, custom_separator=", ", disabled_slots="[]"):
        return cls.assemble(separator, prompts, custom_separator, disabled_slots, PROMPT_SLOTS)

    @staticmethod
    def assemble(separator, prompts, custom_separator, disabled_slots, slots):
        joiner = custom_separator if separator == "custom" else SEPARATORS.get(separator, ", ")
        disabled = disabled_prompt_names(disabled_slots)
        parts, debug_lines = [], []
        for name in slots:
            if name not in prompts:
                continue
            value = prompts[name] or ""
            enabled = name not in disabled
            if enabled and value:
                parts.append(value)
            status = "ON" if enabled else "OFF"
            debug_lines.append(f"Slot {name.removeprefix('prompt_')}: [{status}] {value[:60]!r}")
        assembled = joiner.join(parts)
        debug = "\n".join([
            "--- Prompt AssemblerX Debug ---",
            f"Separator: {joiner!r}",
            f"Active slots: {len(parts)} / {len(debug_lines)}",
            *debug_lines,
            f"--- Output length: {len(assembled)} chars ---",
        ])
        return io.NodeOutput(assembled, debug)


class PromptAssemblerXAdvanced(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        # ComfyUI caches validator metadata on the node class. Keep the node
        # classes independent so Advanced has its own three-output schema.
        basic = PromptAssemblerX.define_schema()
        return io.Schema(
            node_id="WorkflowXPromptAssemblerXAdvanced",
            display_name="Prompt AssemblerX Advanced",
            category="WorkflowX/Prompting",
            description="Assemble prompt sections, resolve image roles, and number sections with optional find and replace rules.",
            inputs=[
                *basic.inputs,
                io.String.Input("reference_map", default="", optional=True, socketless=True),
                io.String.Input("reference_bindings", default="{}", optional=True, socketless=True),
                io.String.Input("section_rules", default="[]", optional=True, socketless=True),
                io.String.Input("text_options", default="{}", optional=True, socketless=True),
            ],
            outputs=[
                *basic.outputs,
                io.String.Output(display_name="resolved_prompt", tooltip="Assembled text with reference role tokens replaced. Wire this output directly to a prompt input."),
            ],
        )

    @classmethod
    def check_lazy_status(cls, separator, prompts, custom_separator=", ", disabled_slots="[]",
                          reference_map="", reference_bindings="{}", section_rules="[]", text_options="{}"):
        return PromptAssemblerX.check_lazy_status(separator, prompts, custom_separator, disabled_slots)

    @classmethod
    def execute(cls, separator, prompts, custom_separator=", ", disabled_slots="[]",
                reference_map="", reference_bindings="{}", section_rules="[]", text_options="{}"):
        warnings = set()
        disabled = disabled_prompt_names(disabled_slots)
        options = json.loads(text_options)
        ordered = [slot for slot in options.get("order", []) if slot in PROMPT_SLOTS]
        slots = list(dict.fromkeys(ordered + PROMPT_SLOTS))
        prompts = apply_text_options(prompts, disabled, options)
        prompts = apply_section_rules(prompts, disabled, section_rules, warnings, slots)
        assembled, debug = PromptAssemblerX.assemble(separator, prompts, custom_separator, disabled_slots, slots).result
        if reference_map:
            debug += "\n--- Queued reference bindings ---\n" + reference_map
        resolved = resolve_reference_tokens(assembled, reference_bindings, warnings)
        if warnings:
            debug += "\n--- Unresolved references ---\n" + "\n".join(sorted(warnings))
        for warning in sorted(warnings):
            logger.warning("Prompt AssemblerX Advanced: %s", warning)
        return io.NodeOutput(assembled, debug, resolved)


def apply_text_options(prompts, disabled, options):
    prefixes = {entry["section"]: entry for entry in options.get("autoAdd", []) if entry["text"]}
    externals = {entry["key"]: entry["value"] for entry in options.get("externals", []) if entry["key"]}
    expansions = {entry["key"]: entry["value"] for entry in options.get("expanders", [])
                  if entry["key"] and entry["key"] not in externals}
    if not prefixes and not expansions and not externals:
        return prompts

    def literal_pattern(values):
        return re.compile("|".join(re.escape(key) for key in sorted(values, key=len, reverse=True))) if values else None

    external_pattern = literal_pattern(externals)
    expander_pattern = literal_pattern(expansions)

    def external_value(match):
        key = match.group()
        value = externals[key]
        if value is None:
            raise ValueError(
                f"Prompt AssemblerX Advanced #{options.get('assembler', '?')}: select a PromptX Externals "
                f"node for {key} in Reference Settings → Externals."
            )
        return value

    updated = prompts.copy()
    for slot, value in prompts.items():
        if slot in disabled:
            continue
        text = value or ""
        if slot in prefixes:
            prefix = prefixes[slot]
            delimiter = "\n" if prefix["delimiter"] == "newline" else ""
            text = prefix["text"] + delimiter + text
        if external_pattern:
            text = external_pattern.sub(external_value, text)
        if expander_pattern:
            text = expander_pattern.sub(lambda match: expansions[match.group()], text)
        updated[slot] = text
    return updated


def format_section_label(template, position):
    letter = ""
    index = position
    while index:
        index, digit = divmod(index - 1, 26)
        letter = chr(ord("A") + digit) + letter
    return template.replace("{n}", str(position)).replace("{a}", letter)


def apply_section_rules(prompts, disabled, raw_rules, warnings, slots):
    rules = {rule["find"]: rule for rule in json.loads(raw_rules) if rule["find"]}
    pattern = re.compile("|".join(re.escape(marker) for marker in sorted(rules, key=len, reverse=True))) if rules else None
    updated = prompts.copy()
    active_slots = []
    labels = {rule["alias"]: set() for rule in rules.values() if rule.get("alias")}
    position = 0

    def replace_rule(match):
        rule = rules[match.group()]
        value = format_section_label(rule["replace"], position)
        if rule.get("alias"):
            labels[rule["alias"]].add(value)
        return value

    for slot in slots:
        text = prompts.get(slot)
        if slot in disabled or not text:
            continue
        active_slots.append(slot)
        if pattern and pattern.search(text):
            position += 1
            updated[slot] = pattern.sub(replace_rule, text)
    alias_pattern = re.compile("|".join([
        *(re.escape(alias) for alias in sorted(labels, key=len, reverse=True)),
        r"\{\{section:[^{}\r\n]+\}\}",
    ]))

    def replace_alias(match):
        alias = match.group()
        values = labels.get(alias)
        if values and len(values) == 1:
            return next(iter(values))
        if values is None:
            warnings.add(f"Alias {alias} is undefined.")
        elif not values:
            warnings.add(f"Alias {alias} has no matching enabled text.")
        else:
            warnings.add(f"Alias {alias} has multiple values. Use a distinct Find marker for its target.")
        return alias

    for slot in active_slots:
        updated[slot] = alias_pattern.sub(replace_alias, updated[slot])
    return updated


def resolve_reference_tokens(prompt, bindings, warnings):
    roles = json.loads(bindings)
    pattern = re.compile("|".join([
        *(re.escape(token) for token in sorted(roles, key=len, reverse=True)),
        r"<[A-Za-z_][A-Za-z0-9_]*_REF>",
    ]))

    def replacement(match):
        token = match.group()
        value = roles.get(token)
        if value is None:
            reason = "has no enabled reference" if token in roles else "is undefined"
            warnings.add(f"Reference {token} {reason}.")
            return token
        return value

    return pattern.sub(replacement, prompt)


class ResolveAssemblerReferences(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id="WorkflowXResolveAssemblerReferences",
            display_name="Resolve Assembler References",
            category="WorkflowX/Internal",
            description="Internal queue step for Prompt AssemblerX Advanced.",
            is_dev_only=True,
            inputs=[io.String.Input("prompt", force_input=True), io.String.Input("bindings")],
            outputs=[io.String.Output()],
        )

    @classmethod
    def execute(cls, prompt, bindings):
        warnings = set()
        resolved = resolve_reference_tokens(prompt, bindings, warnings)
        for warning in sorted(warnings):
            logger.warning("Prompt AssemblerX Advanced: %s", warning)
        return io.NodeOutput(resolved)
