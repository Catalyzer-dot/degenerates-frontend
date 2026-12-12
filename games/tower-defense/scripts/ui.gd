extends CanvasLayer

const COLOR_GOLD := Color(0.984, 0.749, 0.141, 1.0)
const COLOR_EMERALD := Color(0.204, 0.827, 0.600, 1.0)
const COLOR_CORAL := Color(0.957, 0.247, 0.369, 1.0)
const COLOR_CYAN := Color(0.220, 0.741, 0.973, 1.0)
const COLOR_VIOLET := Color(0.655, 0.545, 0.980, 1.0)
const COLOR_MUTED := Color(0.55, 0.62, 0.72, 0.85)
const COLOR_TEXT_LIGHT := Color(0.92, 0.96, 1.0, 1.0)

@onready var damage_flash_overlay: Panel = $HudRoot/DamageFlashOverlay
@onready var money_label: Label = $HudRoot/TopBarMargin/TopRow/StatusCapsule/StatusRow/MoneyItem/MoneyLabel
@onready var lives_dot: Panel = $HudRoot/TopBarMargin/TopRow/StatusCapsule/StatusRow/LivesItem/LivesDot
@onready var lives_label: Label = $HudRoot/TopBarMargin/TopRow/StatusCapsule/StatusRow/LivesItem/LivesLabel
@onready var wave_label: Label = $HudRoot/TopBarMargin/TopRow/StatusCapsule/StatusRow/WaveItem/WaveLabel
@onready var enemy_count_badge: PanelContainer = $HudRoot/TopBarMargin/TopRow/StatusCapsule/StatusRow/WaveItem/EnemyCountBadge
@onready var enemy_count_label: Label = $HudRoot/TopBarMargin/TopRow/StatusCapsule/StatusRow/WaveItem/EnemyCountBadge/CountLabel
@onready var score_label: Label = $HudRoot/TopBarMargin/TopRow/StatusCapsule/StatusRow/ScoreItem/ScoreLabel

@onready var speed_button: Button = $HudRoot/TopBarMargin/TopRow/TopRightBar/SpeedButton
@onready var pause_button: Button = $HudRoot/TopBarMargin/TopRow/TopRightBar/PauseButton

@onready var feedback_panel: PanelContainer = $HudRoot/FeedbackPanel
@onready var feedback_label: Label = $HudRoot/FeedbackPanel/FeedbackLabel
@onready var build_hint_panel: PanelContainer = $HudRoot/BuildHintPanel

@onready var tower1_button: Button = $HudRoot/BottomBar/HBox/Tower1Button
@onready var tower2_button: Button = $HudRoot/BottomBar/HBox/Tower2Button
@onready var tower3_button: Button = $HudRoot/BottomBar/HBox/Tower3Button
@onready var start_button: Button = $HudRoot/BottomBar/HBox/StartButton
@onready var start_primary_label: Label = $HudRoot/BottomBar/HBox/StartButton/StartContent/PrimaryLabel
@onready var start_sub_label: Label = $HudRoot/BottomBar/HBox/StartButton/StartContent/SubLabel

@onready var tower1_icon: TextureRect = $HudRoot/BottomBar/HBox/Tower1Button/CardMargin/CardRow/TowerIcon
@onready var tower1_name: Label = $HudRoot/BottomBar/HBox/Tower1Button/CardMargin/CardRow/TextCol/HeaderRow/NameLabel
@onready var tower1_key: Label = $HudRoot/BottomBar/HBox/Tower1Button/CardMargin/CardRow/TextCol/HeaderRow/KeyBadge/KeyLabel
@onready var tower1_cost: Label = $HudRoot/BottomBar/HBox/Tower1Button/CardMargin/CardRow/TextCol/CostLabel

@onready var tower2_icon: TextureRect = $HudRoot/BottomBar/HBox/Tower2Button/CardMargin/CardRow/TowerIcon
@onready var tower2_name: Label = $HudRoot/BottomBar/HBox/Tower2Button/CardMargin/CardRow/TextCol/HeaderRow/NameLabel
@onready var tower2_key: Label = $HudRoot/BottomBar/HBox/Tower2Button/CardMargin/CardRow/TextCol/HeaderRow/KeyBadge/KeyLabel
@onready var tower2_cost: Label = $HudRoot/BottomBar/HBox/Tower2Button/CardMargin/CardRow/TextCol/CostLabel

@onready var tower3_icon: TextureRect = $HudRoot/BottomBar/HBox/Tower3Button/CardMargin/CardRow/TowerIcon
@onready var tower3_name: Label = $HudRoot/BottomBar/HBox/Tower3Button/CardMargin/CardRow/TextCol/HeaderRow/NameLabel
@onready var tower3_key: Label = $HudRoot/BottomBar/HBox/Tower3Button/CardMargin/CardRow/TextCol/HeaderRow/KeyBadge/KeyLabel
@onready var tower3_cost: Label = $HudRoot/BottomBar/HBox/Tower3Button/CardMargin/CardRow/TextCol/CostLabel

@onready var inspector_panel: PanelContainer = $HudRoot/TowerInspectorPanel
@onready var inspector_accent: ColorRect = $HudRoot/TowerInspectorPanel/HBox/AccentBar
@onready var inspector_title: Label = $HudRoot/TowerInspectorPanel/HBox/InfoBox/TitleLabel
@onready var inspector_stats: Label = $HudRoot/TowerInspectorPanel/HBox/InfoBox/StatsLabel
@onready var upgrade_button: Button = $HudRoot/TowerInspectorPanel/HBox/UpgradeButton
@onready var sell_button: Button = $HudRoot/TowerInspectorPanel/HBox/SellButton

@onready var modal_backdrop: ColorRect = $HudRoot/ModalBackdrop
@onready var pause_panel: PanelContainer = $HudRoot/PausePanel
@onready var game_over_panel: PanelContainer = $HudRoot/GameOverPanel
@onready var game_over_score: Label = $HudRoot/GameOverPanel/VBox/ScoreHero
@onready var game_over_stats: Label = $HudRoot/GameOverPanel/VBox/StatsLabel
@onready var victory_panel: PanelContainer = $HudRoot/VictoryPanel
@onready var victory_score: Label = $HudRoot/VictoryPanel/VBox/ScoreHero
@onready var victory_stats: Label = $HudRoot/VictoryPanel/VBox/StatsLabel

var feedback_timer := 0.0
var damage_flash_timer := 0.0
const DAMAGE_FLASH_DURATION := 0.30

var _current_money := 120
var _selected_upgrade_cost := 0
var _selected_tower_maxed := false
var _inspected_tower: Node2D = null

var _btn_normal_style: StyleBox = null
var _btn_disabled_style: StyleBox = null
var _speed_active_style: StyleBoxFlat = null
var _pause_active_style: StyleBoxFlat = null
var _upgrade_max_style: StyleBoxFlat = null
var _lives_dot_normal: StyleBoxFlat = null
var _lives_dot_danger: StyleBoxFlat = null
var _card_selected_styles := {}

func _ready() -> void:
	modal_backdrop.visible = false
	pause_panel.visible = false
	game_over_panel.visible = false
	victory_panel.visible = false
	inspector_panel.visible = false
	feedback_panel.visible = false
	build_hint_panel.visible = false
	if damage_flash_overlay:
		damage_flash_overlay.visible = false
		damage_flash_overlay.modulate.a = 0.0

	_btn_normal_style = tower1_button.get_theme_stylebox("normal")
	_btn_disabled_style = upgrade_button.get_theme_stylebox("disabled")

	_card_selected_styles["basic"] = _make_card_selected_style(COLOR_CYAN)
	_card_selected_styles["rapid"] = _make_card_selected_style(COLOR_GOLD)
	_card_selected_styles["slow"] = _make_card_selected_style(COLOR_VIOLET)

	_speed_active_style = StyleBoxFlat.new()
	_speed_active_style.bg_color = Color(0.07, 0.24, 0.32, 0.96)
	_speed_active_style.set_border_width_all(1)
	_speed_active_style.border_color = COLOR_CYAN
	_speed_active_style.set_corner_radius_all(8)
	_speed_active_style.content_margin_left = 8.0
	_speed_active_style.content_margin_top = 5.0
	_speed_active_style.content_margin_right = 8.0
	_speed_active_style.content_margin_bottom = 5.0

	_pause_active_style = StyleBoxFlat.new()
	_pause_active_style.bg_color = Color(0.24, 0.17, 0.06, 0.95)
	_pause_active_style.set_border_width_all(1)
	_pause_active_style.border_color = COLOR_GOLD
	_pause_active_style.set_corner_radius_all(8)
	_pause_active_style.content_margin_left = 8.0
	_pause_active_style.content_margin_top = 5.0
	_pause_active_style.content_margin_right = 8.0
	_pause_active_style.content_margin_bottom = 5.0

	_upgrade_max_style = StyleBoxFlat.new()
	_upgrade_max_style.bg_color = Color(0.20, 0.15, 0.05, 0.82)
	_upgrade_max_style.set_border_width_all(1)
	_upgrade_max_style.border_color = Color(0.984, 0.749, 0.141, 0.65)
	_upgrade_max_style.set_corner_radius_all(8)
	_upgrade_max_style.content_margin_left = 8.0
	_upgrade_max_style.content_margin_top = 5.0
	_upgrade_max_style.content_margin_right = 8.0
	_upgrade_max_style.content_margin_bottom = 5.0

	_lives_dot_normal = StyleBoxFlat.new()
	_lives_dot_normal.bg_color = COLOR_EMERALD
	_lives_dot_normal.set_corner_radius_all(4)

	_lives_dot_danger = StyleBoxFlat.new()
	_lives_dot_danger.bg_color = COLOR_CORAL
	_lives_dot_danger.set_corner_radius_all(4)

	# 嵌入由全局静态纹理工厂烘焙的 32x32 极简高清微缩炮塔图标
	if tower1_icon:
		tower1_icon.texture = TowerArtFactory.get_ui_icon_texture("basic")
	if tower2_icon:
		tower2_icon.texture = TowerArtFactory.get_ui_icon_texture("rapid")
	if tower3_icon:
		tower3_icon.texture = TowerArtFactory.get_ui_icon_texture("slow")

	# 同步造塔卡价格标签（严格跟随 main.gd 数值常量）
	var main = get_parent()
	if main and main.has_method("get_tower_build_cost"):
		var c1: int = main.get_tower_build_cost("basic")
		var c2: int = main.get_tower_build_cost("rapid")
		var c3: int = main.get_tower_build_cost("slow")
		tower1_cost.text = "$%d" % c1
		tower2_cost.text = "$%d" % c2
		tower3_cost.text = "$%d" % c3
		tower1_button.gui_input.connect(_on_build_btn_gui_input.bind("basic", c1, "重炮塔"))
		tower2_button.gui_input.connect(_on_build_btn_gui_input.bind("rapid", c2, "速射塔"))
		tower3_button.gui_input.connect(_on_build_btn_gui_input.bind("slow", c3, "减速塔"))
	else:
		tower1_button.gui_input.connect(_on_build_btn_gui_input.bind("basic", 50, "重炮塔"))
		tower2_button.gui_input.connect(_on_build_btn_gui_input.bind("rapid", 85, "速射塔"))
		tower3_button.gui_input.connect(_on_build_btn_gui_input.bind("slow", 75, "减速塔"))

	start_button.gui_input.connect(_on_start_btn_gui_input)
	upgrade_button.gui_input.connect(_on_upgrade_btn_gui_input)

func _make_card_selected_style(accent: Color) -> StyleBoxFlat:
	var sb := StyleBoxFlat.new()
	sb.bg_color = Color(accent.r * 0.22, accent.g * 0.22, accent.b * 0.26, 0.95)
	sb.set_border_width_all(2)
	sb.border_color = accent
	sb.set_corner_radius_all(8)
	sb.shadow_color = Color(accent.r, accent.g, accent.b, 0.28)
	sb.shadow_size = 6
	sb.content_margin_left = 8.0
	sb.content_margin_top = 5.0
	sb.content_margin_right = 8.0
	sb.content_margin_bottom = 5.0
	return sb

func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var main = get_parent()
		if not main or main._is_terminal_state():
			return
		if event.keycode == KEY_P:
			if main.has_method("toggle_pause"):
				main.toggle_pause()
				get_viewport().set_input_as_handled()
		elif event.keycode == KEY_ESCAPE and pause_panel.visible:
			if main.has_method("toggle_pause"):
				main.toggle_pause()
				get_viewport().set_input_as_handled()

func _process(delta: float) -> void:
	if feedback_timer > 0.0:
		feedback_timer -= delta
		if feedback_timer <= 0.0:
			feedback_timer = 0.0
			feedback_panel.visible = false
			feedback_panel.modulate.a = 1.0
		elif feedback_timer < 0.45:
			feedback_panel.modulate.a = clampf(feedback_timer / 0.45, 0.0, 1.0)

	if damage_flash_timer > 0.0 and damage_flash_overlay:
		damage_flash_timer = maxf(0.0, damage_flash_timer - delta)
		if damage_flash_timer <= 0.0:
			damage_flash_overlay.visible = false
			damage_flash_overlay.modulate.a = 0.0
		else:
			damage_flash_overlay.modulate.a = clampf(damage_flash_timer / DAMAGE_FLASH_DURATION, 0.0, 1.0)

	if inspector_panel.visible:
		if _inspected_tower and is_instance_valid(_inspected_tower):
			_position_inspector(_inspected_tower)
		else:
			hide_tower_inspector()

func trigger_damage_flash() -> void:
	if not damage_flash_overlay:
		return
	damage_flash_timer = DAMAGE_FLASH_DURATION
	damage_flash_overlay.visible = true
	damage_flash_overlay.modulate.a = 1.0

func show_feedback(message: String, duration: float = 2.2) -> void:
	feedback_label.text = message
	feedback_panel.visible = true
	feedback_panel.modulate.a = 1.0
	feedback_timer = duration

func update_money(amount: int) -> void:
	_current_money = amount
	money_label.text = "$%d" % amount

func update_lives(amount: int) -> void:
	lives_label.text = "%d" % amount
	var is_low := amount <= 5
	lives_label.add_theme_color_override("font_color", COLOR_CORAL if is_low else COLOR_EMERALD)
	if lives_dot and _lives_dot_danger and _lives_dot_normal:
		lives_dot.add_theme_stylebox_override("panel", _lives_dot_danger if is_low else _lives_dot_normal)

func update_score(score: int) -> void:
	score_label.text = "%d" % score

func update_speed(is_fast: bool) -> void:
	speed_button.text = "2x" if is_fast else "1x"
	if _speed_active_style and _btn_normal_style:
		speed_button.add_theme_stylebox_override("normal", _speed_active_style if is_fast else _btn_normal_style)
	speed_button.add_theme_color_override("font_color", Color(0.85, 0.99, 1.0, 1.0) if is_fast else Color(0.75, 0.92, 1.0, 1.0))

func update_pause_state(is_paused: bool) -> void:
	pause_button.text = "继续" if is_paused else "暂停"
	if _pause_active_style and _btn_normal_style:
		pause_button.add_theme_stylebox_override("normal", _pause_active_style if is_paused else _btn_normal_style)
	pause_button.add_theme_color_override("font_color", Color(1.0, 0.92, 0.65, 1.0) if is_paused else Color(0.86, 0.91, 0.97, 1.0))
	pause_panel.visible = is_paused
	_sync_modal_backdrop()

func update_wave_state(current_wave: int, max_waves: int, state: int, remaining_enemies: int) -> void:
	var main = get_parent()
	var is_terminal: bool = (state == main.WaveState.VICTORY or state == main.WaveState.GAME_OVER)
	speed_button.disabled = is_terminal
	pause_button.disabled = is_terminal

	if state == main.WaveState.IDLE:
		wave_label.text = "第 0/%d 波" % max_waves
		enemy_count_badge.visible = false
		start_button.disabled = false
		start_primary_label.text = "▶ 开始第 1 波"
		start_primary_label.add_theme_color_override("font_color", Color(0.84, 0.98, 1.0, 1.0))
		start_sub_label.text = "[Space]"
		start_sub_label.visible = true
	elif state == main.WaveState.SPAWNING or state == main.WaveState.ACTIVE:
		wave_label.text = "第 %d/%d 波" % [current_wave, max_waves]
		enemy_count_label.text = "余 %d" % remaining_enemies
		enemy_count_badge.visible = true
		start_button.disabled = true
		start_primary_label.text = "作战中 (余 %d)" % remaining_enemies
		start_primary_label.add_theme_color_override("font_color", COLOR_MUTED)
		start_sub_label.visible = false
	elif state == main.WaveState.CLEARED:
		wave_label.text = "第 %d/%d 波 · 已清场" % [current_wave, max_waves]
		enemy_count_badge.visible = false
		start_button.disabled = false
		start_primary_label.text = "▶ 开始第 %d 波" % mini(current_wave + 1, max_waves)
		start_primary_label.add_theme_color_override("font_color", Color(0.84, 0.98, 1.0, 1.0))
		start_sub_label.text = "[Space]"
		start_sub_label.visible = true
	elif state == main.WaveState.VICTORY:
		wave_label.text = "全 %d 波通关" % max_waves
		enemy_count_badge.visible = false
		start_button.disabled = true
		start_primary_label.text = "★ 已通关"
		start_primary_label.add_theme_color_override("font_color", COLOR_EMERALD)
		start_sub_label.visible = false
	elif state == main.WaveState.GAME_OVER:
		wave_label.text = "第 %d/%d 波 · 失守" % [maxi(1, current_wave), max_waves]
		enemy_count_badge.visible = false
		start_button.disabled = true
		start_primary_label.text = "防线失守"
		start_primary_label.add_theme_color_override("font_color", COLOR_CORAL)
		start_sub_label.visible = false

func update_build_buttons(money: int, selected_type: String, is_terminal: bool) -> void:
	var main = get_parent()
	var c1: int = main.get_tower_build_cost("basic") if main and main.has_method("get_tower_build_cost") else 50
	var c2: int = main.get_tower_build_cost("rapid") if main and main.has_method("get_tower_build_cost") else 85
	var c3: int = main.get_tower_build_cost("slow") if main and main.has_method("get_tower_build_cost") else 75

	_sync_tower_card(tower1_button, tower1_icon, tower1_name, tower1_key, tower1_cost, "basic", money >= c1, is_terminal, selected_type == "basic", COLOR_CYAN)
	_sync_tower_card(tower2_button, tower2_icon, tower2_name, tower2_key, tower2_cost, "rapid", money >= c2, is_terminal, selected_type == "rapid", COLOR_GOLD)
	_sync_tower_card(tower3_button, tower3_icon, tower3_name, tower3_key, tower3_cost, "slow", money >= c3, is_terminal, selected_type == "slow", COLOR_VIOLET)
	build_hint_panel.visible = (selected_type != "" and not is_terminal)

func set_selected_build_type(selected_type: String) -> void:
	var main = get_parent()
	var is_terminal: bool = main._is_terminal_state() if main and main.has_method("_is_terminal_state") else false
	update_build_buttons(_current_money, selected_type, is_terminal)

func _sync_tower_card(
	btn: Button,
	icon_rect: TextureRect,
	name_lbl: Label,
	key_lbl: Label,
	cost_lbl: Label,
	tower_type: String,
	can_afford: bool,
	is_terminal: bool,
	is_selected: bool,
	accent: Color
) -> void:
	btn.disabled = is_terminal or not can_afford
	if is_selected and _card_selected_styles.has(tower_type):
		btn.add_theme_stylebox_override("normal", _card_selected_styles[tower_type])
		if icon_rect:
			icon_rect.modulate = Color(1.0, 1.0, 1.0, 1.0)
		name_lbl.add_theme_color_override("font_color", Color(1.0, 1.0, 1.0, 1.0))
		key_lbl.add_theme_color_override("font_color", accent)
		cost_lbl.add_theme_color_override("font_color", COLOR_GOLD)
	else:
		if _btn_normal_style:
			btn.add_theme_stylebox_override("normal", _btn_normal_style)
		if is_terminal:
			if icon_rect:
				icon_rect.modulate = Color(0.65, 0.70, 0.78, 0.45)
			name_lbl.add_theme_color_override("font_color", Color(0.5, 0.56, 0.64, 0.65))
			key_lbl.add_theme_color_override("font_color", Color(0.42, 0.48, 0.56, 0.6))
			cost_lbl.add_theme_color_override("font_color", Color(0.5, 0.54, 0.6, 0.65))
		elif not can_afford:
			if icon_rect:
				icon_rect.modulate = Color(0.75, 0.78, 0.85, 0.55)
			name_lbl.add_theme_color_override("font_color", Color(0.62, 0.68, 0.76, 0.72))
			key_lbl.add_theme_color_override("font_color", Color(0.48, 0.54, 0.62, 0.65))
			cost_lbl.add_theme_color_override("font_color", Color(0.957, 0.34, 0.44, 0.88))
		else:
			if icon_rect:
				icon_rect.modulate = Color(1.0, 1.0, 1.0, 0.96)
			name_lbl.add_theme_color_override("font_color", COLOR_TEXT_LIGHT)
			key_lbl.add_theme_color_override("font_color", Color(0.68, 0.78, 0.90, 1.0))
			cost_lbl.add_theme_color_override("font_color", COLOR_GOLD)

func show_tower_inspector(tower: Node2D, next_cfg: Dictionary, money: int) -> void:
	_inspected_tower = tower
	inspector_panel.visible = true

	var accent := COLOR_CYAN
	if tower.tower_type == "rapid":
		accent = COLOR_GOLD
	elif tower.tower_type == "slow":
		accent = COLOR_VIOLET
	inspector_accent.color = accent
	inspector_title.add_theme_color_override("font_color", accent.lightened(0.35))
	inspector_title.text = "%s · Lv.%d" % [tower.tower_name, tower.level]

	var sell_refund := int(tower.get_sell_refund())
	if next_cfg.is_empty():
		_selected_tower_maxed = true
		_selected_upgrade_cost = 0
		var stats_str := "伤 %.0f · 速 %.2f/s · 程 %.0f" % [tower.damage, tower.attack_speed, tower.attack_range]
		if tower.slow_factor > 0.0:
			stats_str += " · 减 %d%%" % int(round(tower.slow_factor * 100.0))
		if tower.splash_radius > 0.0:
			stats_str += " · 溅 %.0f" % tower.splash_radius
		inspector_stats.text = stats_str
		upgrade_button.text = "已满级 MAX"
		upgrade_button.disabled = true
		if _upgrade_max_style:
			upgrade_button.add_theme_stylebox_override("disabled", _upgrade_max_style)
		upgrade_button.add_theme_color_override("font_disabled_color", Color(0.992, 0.88, 0.48, 0.96))
	else:
		_selected_tower_maxed = false
		_selected_upgrade_cost = int(next_cfg["cost"])
		var next_dmg := float(next_cfg["damage"])
		var next_spd := float(next_cfg["attack_speed"])
		var next_rng := float(next_cfg["attack_range"])
		var delta_str := "伤 %.0f->%.0f · 速 %.2f->%.2f · 程 %.0f->%.0f" % [
			tower.damage, next_dmg,
			tower.attack_speed, next_spd,
			tower.attack_range, next_rng
		]
		var next_slow := float(next_cfg.get("slow_factor", 0.0))
		if next_slow > 0.0:
			delta_str += " · 减 %d%%" % int(round(next_slow * 100.0))
		inspector_stats.text = delta_str
		upgrade_button.text = "升级 $%d" % _selected_upgrade_cost
		upgrade_button.disabled = money < _selected_upgrade_cost
		if _btn_disabled_style:
			upgrade_button.add_theme_stylebox_override("disabled", _btn_disabled_style)
		upgrade_button.add_theme_color_override("font_disabled_color", Color(0.52, 0.58, 0.66, 0.85))

	sell_button.text = "出售 +$%d" % sell_refund
	inspector_panel.reset_size()
	_position_inspector(tower)

func _position_inspector(tower: Node2D) -> void:
	if not is_inside_tree():
		return
	var vp := get_viewport()
	if not vp:
		return
	var vp_size := vp.get_visible_rect().size
	var panel_size := inspector_panel.get_combined_minimum_size()
	if inspector_panel.size.x > panel_size.x:
		panel_size = inspector_panel.size
	var screen_pos := tower.get_global_transform_with_canvas().origin

	var margin_x := 12.0
	var top_safe := 52.0
	var bottom_safe := vp_size.y - 76.0
	var clearance := 34.0

	var target_x := clampf(
		screen_pos.x - panel_size.x * 0.5,
		margin_x,
		maxf(margin_x, vp_size.x - panel_size.x - margin_x)
	)
	var target_y := screen_pos.y - clearance - panel_size.y
	if target_y < top_safe:
		target_y = screen_pos.y + clearance
	target_y = clampf(target_y, top_safe, maxf(top_safe, bottom_safe - panel_size.y))

	inspector_panel.position = Vector2(round(target_x), round(target_y))

func hide_tower_inspector() -> void:
	_inspected_tower = null
	inspector_panel.visible = false

func show_game_over(final_score: int, wave: int, lives: int, money: int) -> void:
	hide_tower_inspector()
	build_hint_panel.visible = false
	pause_panel.visible = false
	victory_panel.visible = false
	game_over_score.text = "最终得分 %d" % final_score
	game_over_stats.text = "波次 %d/10 · 生命 %d · 金币 $%d" % [wave, lives, money]
	game_over_panel.visible = true
	_sync_modal_backdrop()

func show_victory(final_score: int, wave: int, lives: int, money: int) -> void:
	hide_tower_inspector()
	build_hint_panel.visible = false
	pause_panel.visible = false
	game_over_panel.visible = false
	victory_score.text = "最终得分 %d" % final_score
	victory_stats.text = "波次 %d/10 · 生命 %d · 金币 $%d" % [wave, lives, money]
	victory_panel.visible = true
	_sync_modal_backdrop()

func _sync_modal_backdrop() -> void:
	modal_backdrop.visible = pause_panel.visible or game_over_panel.visible or victory_panel.visible

func _on_build_btn_gui_input(event: InputEvent, _tower_type: String, cost: int, label_name: String) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		var main = get_parent()
		if main._is_terminal_state():
			return
		if _current_money < cost:
			show_feedback("金币不足！建造%s需要 $%d（当前 $%d）" % [label_name, cost, _current_money])

func _on_start_btn_gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if start_button.disabled:
			var main = get_parent()
			if not main._is_terminal_state():
				show_feedback("当前波次尚未清场，剩余 %d 敌" % main.get_remaining_wave_enemies())

func _on_upgrade_btn_gui_input(event: InputEvent) -> void:
	if event is InputEventMouseButton and event.pressed and event.button_index == MOUSE_BUTTON_LEFT:
		if upgrade_button.disabled:
			var main = get_parent()
			if main._is_terminal_state():
				return
			if _selected_tower_maxed:
				show_feedback("该防御塔已达最高等级 Lv.3")
			elif _selected_upgrade_cost > _current_money:
				show_feedback("金币不足！升级需要 $%d（当前 $%d）" % [_selected_upgrade_cost, _current_money])

func _on_restart_button_pressed() -> void:
	get_parent().restart_game()

func _on_speed_button_pressed() -> void:
	get_parent().toggle_speed()

func _on_pause_button_pressed() -> void:
	var main = get_parent()
	if main and main.has_method("toggle_pause"):
		main.toggle_pause()

func _on_tower1_button_pressed() -> void:
	get_parent()._on_tower_button_pressed("basic")

func _on_tower2_button_pressed() -> void:
	get_parent()._on_tower_button_pressed("rapid")

func _on_tower3_button_pressed() -> void:
	get_parent()._on_tower_button_pressed("slow")

func _on_start_button_pressed() -> void:
	get_parent().on_start_wave_requested()

func _on_upgrade_button_pressed() -> void:
	get_parent().upgrade_selected_tower()

func _on_sell_button_pressed() -> void:
	get_parent().sell_selected_tower()

func _on_close_inspector_button_pressed() -> void:
	get_parent().deselect_tower()
