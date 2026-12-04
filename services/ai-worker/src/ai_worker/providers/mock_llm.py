"""Mock Creative Director. Builds structured directions from the brief with fixed templates, not a language model.

Results are deterministic for a given brief so tests and demos are repeatable. Every run is reported with
`isMock: true` and the UI labels it as mock output.
"""

import re

from ai_worker.contracts import BriefInterpretation, DirectionProposal, InterpretBriefInput, ProviderUsage
from ai_worker.providers.base import InterpretResult

_TEMPLATES = [
    {
        "title": "Bold graphic",
        "visual_style": "Flat graphic illustration with strong shapes and clean typography space",
        "mood": "Confident, energetic",
        "palette": ["#FF5A36", "#1B1F3B", "#FFD23F", "#F7F7F2"],
        "composition": "Centred hero subject on a solid field, generous negative space for a headline",
        "style_prompt": "bold flat graphic illustration, strong geometric shapes, high contrast, clean background",
        "rationale": "A high-contrast graphic treatment reads instantly at small sizes and in busy feeds.",
    },
    {
        "title": "Natural documentary",
        "visual_style": "Photographic, natural light, candid real-world setting",
        "mood": "Authentic, warm, optimistic",
        "palette": ["#E8C07D", "#5B8C5A", "#2F3E46", "#F4F1DE"],
        "composition": "Subject in context, shallow depth of field, rule-of-thirds framing",
        "style_prompt": "natural light documentary photograph, candid, shallow depth of field, warm tones",
        "rationale": "A believable real-world scene builds trust and shows the product in use.",
    },
    {
        "title": "Cinematic atmosphere",
        "visual_style": "Cinematic, dramatic lighting with rich colour grading",
        "mood": "Aspirational, dramatic",
        "palette": ["#0B132B", "#3A506B", "#5BC0BE", "#FCA311"],
        "composition": "Low angle, strong rim light, subject silhouetted against a glowing background",
        "style_prompt": "cinematic still, dramatic rim lighting, rich colour grade, atmospheric haze",
        "rationale": "A dramatic, premium look elevates the subject and stands out from typical product shots.",
    },
]


def _first_sentence(text: str, limit: int) -> str:
    sentence = re.split(r"(?<=[.!?])\s+", text.strip(), maxsplit=1)[0]
    return sentence[:limit].rstrip()


def _clip(value: str, limit: int) -> str:
    return value if len(value) <= limit else value[: limit - 1].rstrip() + "…"


class MockBriefInterpreter:
    is_mock = True

    async def interpret(self, request: InterpretBriefInput) -> InterpretResult:
        brief = request.brief
        subject = _first_sentence(brief.text, 300)
        audience = brief.audience or "Not specified"
        tones = [t.strip() for t in re.split(r"[,/]| and ", brief.tone or "") if t.strip()][:10]

        constraints: list[str] = [f"Avoid: {item}" for item in brief.avoid]
        if brief.aspect_ratio:
            constraints.append(f"Aspect ratio {brief.aspect_ratio}")
        if brief.format:
            constraints.append(f"Format: {brief.format}")

        open_questions: list[str] = []
        if not brief.audience:
            open_questions.append("Who is the primary audience?")
        if not brief.tone:
            open_questions.append("What tone should the visual convey?")
        if not brief.must_include:
            open_questions.append("Are there brand elements or products that must appear?")

        interpretation = BriefInterpretation(
            summary=_clip(f"Create a visual for: {subject}", 2000),
            objective=_clip(f"Produce {brief.format or 'a visual'} that communicates: {subject}", 1000),
            audience=_clip(audience, 500),
            tone=tones,
            key_elements=list(brief.must_include)[:20],
            constraints=constraints[:20],
            open_questions=open_questions,
        )

        must = f", featuring {', '.join(brief.must_include)}" if brief.must_include else ""
        avoid = f". Avoid {', '.join(brief.avoid)}" if brief.avoid else ""
        directions = [
            DirectionProposal(
                title=t["title"],
                summary=_clip(f"{t['visual_style']} interpretation of: {subject}", 1500),
                visual_style=t["visual_style"],
                mood=t["mood"],
                palette=t["palette"],
                composition=t["composition"],
                prompt_seed=_clip(f"{subject}{must}. {t['style_prompt']}{avoid}", 4000),
                rationale_summary=t["rationale"],
            )
            for t in _TEMPLATES[: request.direction_count]
        ]
        return InterpretResult(interpretation=interpretation, directions=directions, usage=ProviderUsage())
