"""Open Graph HTML shells for WhatsApp link previews."""

from __future__ import annotations

import html


def _esc(value: str) -> str:
    return html.escape(value, quote=True)


def render_invite_html(
    *,
    game_id: str,
    white_name: str,
    black_name: str,
    invite_url: str,
    spa_url: str,
    image_url: str,
) -> str:
    title = f"Chess challenge: {white_name} vs {black_name}"
    desc = "I've challenged you to a chess game! Play whenever you have time."
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <title>{_esc(title)}</title>
  <meta property="og:type" content="website"/>
  <meta property="og:title" content="{_esc(title)}"/>
  <meta property="og:description" content="{_esc(desc)}"/>
  <meta property="og:url" content="{_esc(invite_url)}"/>
  <meta property="og:image" content="{_esc(image_url)}"/>
  <meta property="og:image:type" content="image/png"/>
  <meta name="twitter:card" content="summary_large_image"/>
  <meta name="twitter:title" content="{_esc(title)}"/>
  <meta name="twitter:description" content="{_esc(desc)}"/>
  <meta name="twitter:image" content="{_esc(image_url)}"/>
  <meta http-equiv="refresh" content="0;url={_esc(spa_url)}"/>
</head>
<body>
  <p>Opening game… <a href="{_esc(spa_url)}">Continue</a></p>
</body>
</html>
"""


def render_move_html(
    *,
    game_id: str,
    ply: int,
    white_name: str,
    black_name: str,
    san: str,
    share_url: str,
    image_url: str,
    spa_url: str,
    current_ply: int,
    status: str,
) -> str:
    title = f"{white_name} vs {black_name} — {san}"
    if status != "active" and current_ply == ply:
        desc = f"Game over. Last move: {san}."
    elif current_ply > ply:
        desc = f"Move {ply}: {san}. Newer moves have been played — open to see the latest position."
    else:
        desc = f"I've made my move ({san}). Your turn!"
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8"/>
  <title>{_esc(title)}</title>
  <meta property="og:type" content="website"/>
  <meta property="og:title" content="{_esc(title)}"/>
  <meta property="og:description" content="{_esc(desc)}"/>
  <meta property="og:url" content="{_esc(share_url)}"/>
  <meta property="og:image" content="{_esc(image_url)}"/>
  <meta property="og:image:type" content="image/png"/>
  <meta name="twitter:card" content="summary_large_image"/>
  <meta name="twitter:title" content="{_esc(title)}"/>
  <meta name="twitter:description" content="{_esc(desc)}"/>
  <meta name="twitter:image" content="{_esc(image_url)}"/>
  <meta http-equiv="refresh" content="0;url={_esc(spa_url)}"/>
</head>
<body>
  <p>Opening game… <a href="{_esc(spa_url)}">Continue to current position</a></p>
</body>
</html>
"""
