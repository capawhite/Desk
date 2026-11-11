from app.tagging.base import Tagger, StubTagger, stub_tagger
from app.tagging.lichess_adapt import maybe_lichess_tagger, reference_available


def get_tagger() -> Tagger:
    lite = maybe_lichess_tagger()
    if lite is not None:
        return lite
    return stub_tagger()


__all__ = ["Tagger", "StubTagger", "stub_tagger", "get_tagger", "reference_available"]
