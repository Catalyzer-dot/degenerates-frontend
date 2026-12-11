extends Node2D

func _ready() -> void:
	queue_redraw()

func _draw() -> void:
	# Deep obsidian arena border glow + subtle tactical coordinate grid
	var minor_col := Color(0.220, 0.741, 0.973, 0.048)
	var major_col := Color(0.220, 0.741, 0.973, 0.095)
	var tick_col := Color(0.220, 0.741, 0.973, 0.20)

	# 40px minor coordinate grid
	for x in range(40, 800, 40):
		var is_major := (x % 160) == 0
		draw_line(Vector2(x, 0), Vector2(x, 600), major_col if is_major else minor_col, 1.0)
	for y in range(40, 600, 40):
		var is_major := (y % 160) == 0
		draw_line(Vector2(0, y), Vector2(800, y), major_col if is_major else minor_col, 1.0)

	# Major intersection '+' calibration markers
	for x in range(160, 800, 160):
		for y in range(160, 600, 160):
			draw_line(Vector2(x - 4, y), Vector2(x + 4, y), tick_col, 1.1)
			draw_line(Vector2(x, y - 4), Vector2(x, y + 4), tick_col, 1.1)

	# Outer tactical perimeter hairline frame
	draw_rect(Rect2(1, 1, 798, 598), Color(0.220, 0.741, 0.973, 0.18), false, 1.5)

	# Corner L-brackets
	var bracket_col := Color(0.220, 0.741, 0.973, 0.42)
	var arm := 18.0
	var m := 6.0
	draw_line(Vector2(m, m), Vector2(m + arm, m), bracket_col, 1.8)
	draw_line(Vector2(m, m), Vector2(m, m + arm), bracket_col, 1.8)
	draw_line(Vector2(800 - m, m), Vector2(800 - m - arm, m), bracket_col, 1.8)
	draw_line(Vector2(800 - m, m), Vector2(800 - m, m + arm), bracket_col, 1.8)
	draw_line(Vector2(m, 600 - m), Vector2(m + arm, 600 - m), bracket_col, 1.8)
	draw_line(Vector2(m, 600 - m), Vector2(m, 600 - m - arm), bracket_col, 1.8)
	draw_line(Vector2(800 - m, 600 - m), Vector2(800 - m - arm, 600 - m), bracket_col, 1.8)
	draw_line(Vector2(800 - m, 600 - m), Vector2(800 - m, 600 - m - arm), bracket_col, 1.8)
