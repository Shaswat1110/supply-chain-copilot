"""Search the policy documents: split them by heading, then rank sections with BM25."""

import math
import re
from collections import Counter
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

KNOWLEDGE_DIR = Path(__file__).parent / "knowledge"
STOPWORDS = frozenset(
    "a an and are as at be by can do does for from how i if in is it its of on or "
    "that the their they this to was what when which who will with".split()
)


@dataclass(frozen=True)
class Chunk:
    source: str  # for example "returns-policy.md > Refund timing"
    text: str


def tokenize(text: str) -> list[str]:
    tokens = []
    for word in re.findall(r"[a-z0-9]+", text.lower()):
        if word in STOPWORDS:
            continue
        # Light plural handling so "refunds" matches "refund".
        if len(word) > 3 and word.endswith("s") and not word.endswith("ss"):
            word = word[:-1]
        tokens.append(word)
    return tokens


def load_chunks(folder: Path = KNOWLEDGE_DIR) -> list[Chunk]:
    chunks = []
    for path in sorted(folder.glob("*.md")):
        for section in re.split(r"^## ", path.read_text(encoding="utf-8"), flags=re.M)[1:]:
            heading, _, body = section.partition("\n")
            heading = heading.strip()
            chunks.append(Chunk(f"{path.name} > {heading}", f"{heading}. {body.strip()}"))
    return chunks


class Index:
    def __init__(self, chunks: list[Chunk], k1: float = 1.5, b: float = 0.75):
        self.chunks, self.k1, self.b = chunks, k1, b
        self.tokens = [tokenize(chunk.text) for chunk in chunks]
        self.avg_length = sum(map(len, self.tokens)) / max(len(chunks), 1)
        document_frequency = Counter(term for tokens in self.tokens for term in set(tokens))
        n = len(chunks)
        self.idf = {
            term: math.log(1 + (n - df + 0.5) / (df + 0.5))
            for term, df in document_frequency.items()
        }

    def search(self, query: str, k: int = 3) -> list[tuple[float, Chunk]]:
        terms = tokenize(query)
        scored = []
        for chunk, tokens in zip(self.chunks, self.tokens):
            counts = Counter(tokens)
            score = 0.0
            for term in terms:
                if term in counts:
                    tf = counts[term]
                    norm = 1 - self.b + self.b * len(tokens) / self.avg_length
                    score += self.idf[term] * tf * (self.k1 + 1) / (tf + self.k1 * norm)
            if score > 0:
                scored.append((score, chunk))
        return sorted(scored, key=lambda pair: -pair[0])[:k]


@lru_cache(maxsize=1)
def default_index() -> Index:
    return Index(load_chunks())
