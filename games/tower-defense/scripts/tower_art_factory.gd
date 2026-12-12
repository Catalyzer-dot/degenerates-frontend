class_name TowerArtFactory
extends RefCounted

## Static supersampled vector-to-ImageTexture factory for Godot 4.3 WebGL2 (gl_compatibility).
## Uses native ThorVG SVG rasterization at 4x logical resolution with mipmaps and global
## dictionary caching so every turret, base, ring, slot, projectile, and UI icon stays
## razor-sharp at any rotation angle with zero per-frame allocation.

const SPRITE_SUPERSAMPLE := 4.0
const ICON_SUPERSAMPLE := 2.0

static var _cache: Dictionary = {}
static var _total_bake_ms: float = 0.0
static var _bake_count: int = 0

static func clear_cache() -> void:
	_cache.clear()
	_total_bake_ms = 0.0
	_bake_count = 0

static func get_cache_stats() -> Dictionary:
	return {
		"count": _cache.size(),
		"bake_count": _bake_count,
		"total_bake_ms": _total_bake_ms,
	}

static func prewarm() -> float:
	var t0 := Time.get_ticks_usec()
	for t_type: String in ["basic", "rapid", "slow"]:
		get_base_texture(t_type)
		get_ui_icon_texture(t_type)
		get_bullet_texture(t_type)
		get_flash_texture(t_type)
		for lv: int in [1, 2, 3]:
			if lv >= 2:
				get_upgrade_ring_texture(t_type, lv)
			if t_type == "slow":
				get_slow_outer_ring_texture(lv)
				get_slow_inner_ring_texture(lv)
				get_slow_core_texture(lv)
			else:
				get_turret_texture(t_type, lv)
				get_barrel_texture(t_type, lv)
	for slot_state: String in ["idle", "hover", "build", "build_hover", "occupied"]:
		get_slot_texture(slot_state)
	return float(Time.get_ticks_usec() - t0) / 1000.0

static func _rasterize_svg(key: String, svg: String, scale_factor: float = SPRITE_SUPERSAMPLE) -> Texture2D:
	if _cache.has(key):
		return _cache[key]

	var t0 := Time.get_ticks_usec()
	var img := Image.new()
	var err := img.load_svg_from_string(svg, scale_factor)
	if err != OK or img.is_empty():
		push_error("TowerArtFactory: failed to rasterize SVG key=%s err=%d" % [key, err])
		img = Image.create(64, 64, false, Image.FORMAT_RGBA8)
		img.fill(Color(0.22, 0.74, 0.97, 0.5))
	else:
		img.generate_mipmaps()

	var tex := ImageTexture.create_from_image(img)
	_cache[key] = tex
	_bake_count += 1
	_total_bake_ms += float(Time.get_ticks_usec() - t0) / 1000.0
	return tex

static func _accent_hex(tower_type: String) -> String:
	match tower_type:
		"rapid":
			return "#FBBF24"
		"slow":
			return "#67E8F9"
		_:
			return "#38BDF8"

static func _core_hex(tower_type: String) -> String:
	match tower_type:
		"rapid":
			return "#FEF3C7"
		"slow":
			return "#ECFEFF"
		_:
			return "#E0F2FE"

static func _secondary_hex(tower_type: String) -> String:
	match tower_type:
		"rapid":
			return "#F59E0B"
		"slow":
			return "#A78BFA"
		_:
			return "#0EA5E9"

static func _arc_path(cx: float, cy: float, r: float, deg_start: float, deg_end: float) -> String:
	var a0 := deg_to_rad(deg_start)
	var a1 := deg_to_rad(deg_end)
	var x0 := cx + cos(a0) * r
	var y0 := cy + sin(a0) * r
	var x1 := cx + cos(a1) * r
	var y1 := cy + sin(a1) * r
	var large_arc := 1 if absf(deg_end - deg_start) > 180.0 else 0
	var sweep := 1 if deg_end >= deg_start else 0
	return "M %.2f %.2f A %.2f %.2f 0 %d %d %.2f %.2f" % [x0, y0, r, r, large_arc, sweep, x1, y1]

static func _svg_wrap(body: String, w: int = 64, h: int = 64) -> String:
	return '<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">%s</svg>' % [w, h, w, h, body]

# ==============================================================================
# LAYER 0: Fixed Ground Contact Shadow + Matte Obsidian Base
# ==============================================================================

static func get_base_texture(tower_type: String) -> Texture2D:
	var key := "base_%s" % tower_type
	if _cache.has(key):
		return _cache[key]

	var defs := """
	<defs>
		<radialGradient id="ao" cx="50%" cy="50%" r="50%">
			<stop offset="0%" stop-color="#02040A" stop-opacity="0.62"/>
			<stop offset="68%" stop-color="#02040A" stop-opacity="0.34"/>
			<stop offset="100%" stop-color="#02040A" stop-opacity="0.0"/>
		</radialGradient>
		<linearGradient id="ob" x1="0%" y1="0%" x2="0%" y2="100%">
			<stop offset="0%" stop-color="#192438"/>
			<stop offset="100%" stop-color="#0E1525"/>
		</linearGradient>
		<linearGradient id="ob_slow" x1="0%" y1="0%" x2="0%" y2="100%">
			<stop offset="0%" stop-color="#18203A"/>
			<stop offset="100%" stop-color="#0D1224"/>
		</linearGradient>
	</defs>
	"""

	var body := defs
	match tower_type:
		"rapid":
			# Sleek circular matte obsidian turntable with 4 crisp negative-space notches
			body += '<ellipse cx="32" cy="34.5" rx="22" ry="20.5" fill="url(#ao)"/>'
			body += '<circle cx="32" cy="32" r="18.2" fill="url(#ob)" stroke="#475569" stroke-width="1.15" stroke-opacity="0.82"/>'
			body += '<circle cx="32" cy="32" r="15.0" fill="none" stroke="#334155" stroke-width="0.7" stroke-opacity="0.55"/>'
			for deg: float in [45.0, 135.0, 225.0, 315.0]:
				var a := deg_to_rad(deg)
				var x0 := 32.0 + cos(a) * 14.2
				var y0 := 32.0 + sin(a) * 14.2
				var x1 := 32.0 + cos(a) * 17.6
				var y1 := 32.0 + sin(a) * 17.6
				body += '<line x1="%.2f" y1="%.2f" x2="%.2f" y2="%.2f" stroke="#080C14" stroke-width="2.0" stroke-linecap="butt"/>' % [x0, y0, x1, y1]
			body += '<circle cx="32" cy="32" r="11.2" fill="#080C14" stroke="#334155" stroke-width="0.8"/>'
		"slow":
			# Precision flat-topped hexagonal obsidian emitter plinth
			body += '<ellipse cx="32" cy="34.5" rx="22.5" ry="20.5" fill="url(#ao)"/>'
			body += '<path d="M 22.8 15.2 L 41.2 15.2 Q 42.4 15.2 43.0 16.2 L 51.5 31.0 Q 52.1 32.0 51.5 33.0 L 43.0 47.8 Q 42.4 48.8 41.2 48.8 L 22.8 48.8 Q 21.6 48.8 21.0 47.8 L 12.5 33.0 Q 11.9 32.0 12.5 31.0 L 21.0 16.2 Q 21.6 15.2 22.8 15.2 Z" fill="url(#ob_slow)" stroke="#526282" stroke-width="1.15" stroke-opacity="0.82"/>'
			body += '<circle cx="32" cy="32" r="13.2" fill="#080B18" stroke="#334155" stroke-width="0.85"/>'
			body += '<circle cx="32" cy="32" r="8.6" fill="none" stroke="#67E8F9" stroke-width="0.7" stroke-opacity="0.24"/>'
		_:
			# Heavy rounded-octagon matte obsidian plinth (Basic Rail-Cannon)
			body += '<ellipse cx="32" cy="34.8" rx="23" ry="21" fill="url(#ao)"/>'
			body += '<path d="M 24.4 12.8 L 39.6 12.8 Q 41.0 12.8 42.0 13.8 L 50.2 22.0 Q 51.2 23.0 51.2 24.4 L 51.2 39.6 Q 51.2 41.0 50.2 42.0 L 42.0 50.2 Q 41.0 51.2 39.6 51.2 L 24.4 51.2 Q 23.0 51.2 22.0 50.2 L 13.8 42.0 Q 12.8 41.0 12.8 39.6 L 12.8 24.4 Q 12.8 23.0 13.8 22.0 L 22.0 13.8 Q 23.0 12.8 24.4 12.8 Z" fill="url(#ob)" stroke="#4B5E78" stroke-width="1.15" stroke-opacity="0.84"/>'
			# Minimal diagonal alignment hairline ticks (zero rivet clutter)
			for deg: float in [45.0, 135.0, 225.0, 315.0]:
				var a := deg_to_rad(deg)
				var x0 := 32.0 + cos(a) * 14.5
				var y0 := 32.0 + sin(a) * 14.5
				var x1 := 32.0 + cos(a) * 17.5
				var y1 := 32.0 + sin(a) * 17.5
				body += '<line x1="%.2f" y1="%.2f" x2="%.2f" y2="%.2f" stroke="#64748B" stroke-width="0.9" stroke-opacity="0.55" stroke-linecap="round"/>' % [x0, y0, x1, y1]
			body += '<circle cx="32" cy="32" r="12.2" fill="#080C14" stroke="#334155" stroke-width="0.85"/>'

	return _rasterize_svg(key, _svg_wrap(body), SPRITE_SUPERSAMPLE)

# ==============================================================================
# LAYER 1: Restrained Geometric Upgrade Rings (Lv.2 Segmented Arc / Lv.3 Double Ring)
# ==============================================================================

static func get_upgrade_ring_texture(tower_type: String, level: int) -> Texture2D:
	var lv := clampi(level, 2, 3)
	var key := "ring_%s_lv%d" % [tower_type, lv]
	if _cache.has(key):
		return _cache[key]

	var accent := _accent_hex(tower_type)
	var core := _core_hex(tower_type)
	var secondary := _secondary_hex(tower_type)
	var body := ""

	if lv == 2:
		# Clean 3-segment broken arc tick ring with uniform negative-space air gap around all bases
		var r := 23.8
		for i in range(3):
			var base_deg := float(i) * 120.0 - 90.0
			var p := _arc_path(32.0, 32.0, r, base_deg - 42.0, base_deg + 42.0)
			body += '<path d="%s" fill="none" stroke="%s" stroke-width="1.35" stroke-opacity="0.88" stroke-linecap="round"/>' % [p, accent]
			var a := deg_to_rad(base_deg)
			var x0 := 32.0 + cos(a) * (r + 0.6)
			var y0 := 32.0 + sin(a) * (r + 0.6)
			var x1 := 32.0 + cos(a) * (r + 2.6)
			var y1 := 32.0 + sin(a) * (r + 2.6)
			body += '<line x1="%.2f" y1="%.2f" x2="%.2f" y2="%.2f" stroke="%s" stroke-width="1.15" stroke-opacity="0.92" stroke-linecap="round"/>' % [x0, y0, x1, y1, core]
	else:
		# Lv.3: Crisp double-layer ultra-fine luminous concentric rings with clean negative-space margin
		var r_inner := 23.2
		var r_outer := 26.2
		var inner_col := secondary if tower_type == "slow" else accent
		body += '<circle cx="32" cy="32" r="%.2f" fill="none" stroke="%s" stroke-width="1.15" stroke-opacity="0.88"/>' % [r_inner, inner_col]
		for i in range(4):
			var base_deg := float(i) * 90.0
			var p := _arc_path(32.0, 32.0, r_outer, base_deg + 14.0, base_deg + 76.0)
			body += '<path d="%s" fill="none" stroke="%s" stroke-width="0.95" stroke-opacity="0.86" stroke-linecap="round"/>' % [p, core]
			# Crisp 1.45px cardinal geometric diamond node in each gap
			var a := deg_to_rad(base_deg)
			var nx := 32.0 + cos(a) * r_outer
			var ny := 32.0 + sin(a) * r_outer
			body += '<polygon points="%.2f,%.2f %.2f,%.2f %.2f,%.2f %.2f,%.2f" fill="%s" fill-opacity="0.96"/>' % [
				nx, ny - 1.45, nx + 1.45, ny, nx, ny + 1.45, nx - 1.45, ny, core
			]

	return _rasterize_svg(key, _svg_wrap(body), SPRITE_SUPERSAMPLE)

# ==============================================================================
# LAYER 2: Minimalist Rotating Turret Heads (Basic & Rapid)
# ==============================================================================

static func get_turret_texture(tower_type: String, level: int) -> Texture2D:
	var lv := clampi(level, 1, 3)
	var key := "turret_%s_lv%d" % [tower_type, lv]
	if _cache.has(key):
		return _cache[key]

	var accent := _accent_hex(tower_type)
	var core := _core_hex(tower_type)
	var defs := """
	<defs>
		<linearGradient id="ti" x1="0%" y1="0%" x2="0%" y2="100%">
			<stop offset="0%" stop-color="#E8EEF6"/>
			<stop offset="52%" stop-color="#CBD5E1"/>
			<stop offset="100%" stop-color="#8FA1B8"/>
		</linearGradient>
		<linearGradient id="ti_wing" x1="0%" y1="0%" x2="0%" y2="100%">
			<stop offset="0%" stop-color="#CBD5E1"/>
			<stop offset="100%" stop-color="#7C8FA6"/>
		</linearGradient>
	</defs>
	"""
	var body := defs

	if tower_type == "rapid":
		# Sleek aerodynamic circular-wedge turret + clean rear amber crescent arc
		if lv >= 2:
			# Minimalist swept flank winglines separated by clean negative space
			body += '<path d="M 22.5 18.4 L 31.5 18.4 L 34.5 20.6 L 24.5 20.6 Z" fill="url(#ti_wing)" stroke="#080C14" stroke-width="0.7"/>'
			body += '<path d="M 22.5 45.6 L 31.5 45.6 L 34.5 43.4 L 24.5 43.4 Z" fill="url(#ti_wing)" stroke="#080C14" stroke-width="0.7"/>'
			body += '<line x1="23.4" y1="18.6" x2="31.2" y2="18.6" stroke="%s" stroke-width="0.95" stroke-linecap="round"/>' % accent
			body += '<line x1="23.4" y1="45.4" x2="31.2" y2="45.4" stroke="%s" stroke-width="0.95" stroke-linecap="round"/>' % accent
		if lv >= 3:
			# Clean outer amber-white harmonic crescent halo hugging the rear nacelle
			body += '<path d="%s" fill="none" stroke="%s" stroke-width="1.15" stroke-opacity="0.92" stroke-linecap="round"/>' % [_arc_path(28.5, 32.0, 12.6, 134.0, 226.0), core]

		# Main streamlined titanium teardrop-wedge hull
		body += '<path d="M 28.5 21.8 L 35.8 23.6 Q 37.6 24.2 37.6 26.0 L 37.6 38.0 Q 37.6 39.8 35.8 40.4 L 28.5 42.2 A 10.2 10.2 0 1 1 28.5 21.8 Z" fill="url(#ti)" stroke="#080C14" stroke-width="1.0"/>'
		# Crisp black negative-space center divider channel between twin barrel mounts
		body += '<rect x="30.0" y="30.9" width="8.0" height="2.2" rx="0.8" fill="#080C14"/>'
		# Recessed black negative-space circular rear groove
		body += '<path d="%s" fill="none" stroke="#080C14" stroke-width="3.2" stroke-linecap="round"/>' % _arc_path(28.5, 32.0, 6.7, 118.0, 242.0)
		# Pure molten-amber crescent arc indicator
		body += '<path d="%s" fill="none" stroke="%s" stroke-width="1.8" stroke-linecap="round"/>' % [_arc_path(28.5, 32.0, 6.7, 124.0, 236.0), accent]
		if lv >= 3:
			body += '<path d="%s" fill="none" stroke="%s" stroke-width="0.85" stroke-linecap="round"/>' % [_arc_path(28.5, 32.0, 6.7, 134.0, 226.0), core]
		# Clean central matte pivot dot
		body += '<circle cx="28.5" cy="32.0" r="2.3" fill="#0F172A" stroke="#64748B" stroke-width="0.65"/>'
		if lv >= 3:
			body += '<circle cx="28.5" cy="32.0" r="1.15" fill="%s"/>' % core
	else:
		# BASIC: Architectural Bauhaus wide chamfered breech block with negative-space energy spine
		if lv >= 2:
			# Minimalist symmetrical flank wing plates separated by clean negative space
			body += '<path d="M 22.0 18.2 L 35.0 18.2 L 37.6 20.6 L 23.6 20.6 Z" fill="url(#ti_wing)" stroke="#080C14" stroke-width="0.7"/>'
			body += '<path d="M 22.0 45.8 L 35.0 45.8 L 37.6 43.4 L 23.6 43.4 Z" fill="url(#ti_wing)" stroke="#080C14" stroke-width="0.7"/>'
			body += '<line x1="23.2" y1="18.4" x2="34.2" y2="18.4" stroke="%s" stroke-width="1.0" stroke-linecap="round"/>' % accent
			body += '<line x1="23.2" y1="45.6" x2="34.2" y2="45.6" stroke="%s" stroke-width="1.0" stroke-linecap="round"/>' % accent
		if lv >= 3:
			# Clean horizontal luminous flank trim bars aligned with the Bauhaus breech geometry
			body += '<line x1="22.4" y1="16.6" x2="34.8" y2="16.6" stroke="%s" stroke-width="1.05" stroke-opacity="0.92" stroke-linecap="round"/>' % core
			body += '<line x1="22.4" y1="47.4" x2="34.8" y2="47.4" stroke="%s" stroke-width="1.05" stroke-opacity="0.92" stroke-linecap="round"/>' % core

		# Main chamfered titanium octagonal breech housing
		body += '<path d="M 22.0 22.2 L 35.2 22.2 L 39.0 25.4 L 39.0 38.6 L 35.2 41.8 L 22.0 41.8 L 19.0 38.2 L 19.0 25.8 Z" fill="url(#ti)" stroke="#080C14" stroke-width="1.05"/>'
		# Subtle upper clean bevel facet
		body += '<polygon points="22.6,23.2 34.6,23.2 37.2,25.5 21.2,25.5" fill="#F8FAFC" fill-opacity="0.42"/>'
		# Jet-black negative-space central spine slot
		body += '<rect x="22.8" y="29.0" width="14.4" height="6.0" rx="1.6" fill="#080C14"/>'
		# Pure electric cyan energy core bar
		body += '<rect x="24.6" y="30.5" width="10.8" height="3.0" rx="1.2" fill="%s"/>' % accent
		if lv >= 3:
			body += '<rect x="25.6" y="31.2" width="8.8" height="1.6" rx="0.8" fill="#FFFFFF"/>'
		else:
			body += '<rect x="26.2" y="31.4" width="7.6" height="1.2" rx="0.6" fill="%s"/>' % core

	return _rasterize_svg(key, _svg_wrap(body), SPRITE_SUPERSAMPLE)

# ==============================================================================
# LAYER 3: Independent Recoil Barrels (Basic Split-Rail / Rapid Single Needle)
# ==============================================================================

static func get_barrel_texture(tower_type: String, level: int) -> Texture2D:
	var lv := clampi(level, 1, 3)
	var key := "barrel_%s_lv%d" % [tower_type, lv]
	if _cache.has(key):
		return _cache[key]

	var accent := _accent_hex(tower_type)
	var core := _core_hex(tower_type)
	var defs := """
	<defs>
		<linearGradient id="br" x1="0%" y1="0%" x2="0%" y2="100%">
			<stop offset="0%" stop-color="#EEF4FA"/>
			<stop offset="50%" stop-color="#CBD5E1"/>
			<stop offset="100%" stop-color="#8FA1B8"/>
		</linearGradient>
	</defs>
	"""
	var body := defs

	if tower_type == "rapid":
		# Single slender parallel needle barrel centered on y=32 (used twice for reciprocating twin barrels!)
		var tip_x := 55.5 + float(lv - 1) * 1.8
		# Slender titanium needle shaft
		body += '<path d="M 33.0 30.6 L %.2f 31.0 L %.2f 33.0 L 33.0 33.4 Z" fill="url(#br)" stroke="#080C14" stroke-width="0.65"/>' % [tip_x, tip_x]
		# Clean black negative-space barrel collar notch
		body += '<rect x="40.5" y="30.6" width="1.8" height="2.8" fill="#080C14"/>'
		# Pure molten-amber precision muzzle tip sleeve
		body += '<rect x="%.2f" y="30.8" width="3.2" height="2.4" rx="0.5" fill="%s"/>' % [tip_x - 3.6, accent]
		body += '<rect x="%.2f" y="31.3" width="1.8" height="1.4" rx="0.4" fill="%s"/>' % [tip_x - 1.2, core]
	else:
		# BASIC: Iconic Split-Rail Electromagnetic Barrel with crisp black negative-space rail channel
		var tip_x := 56.5 + float(lv - 1) * 2.0
		# Black negative-space split-rail channel core backing
		body += '<rect x="34.0" y="29.4" width="%.2f" height="5.2" fill="#070B12"/>' % (tip_x - 35.5)
		# Upper titanium rail (chamfered muzzle tip)
		body += '<path d="M 33.0 26.2 L %.2f 26.6 L %.2f 28.4 L %.2f 29.8 L 33.0 29.8 Z" fill="url(#br)" stroke="#080C14" stroke-width="0.75"/>' % [tip_x - 2.0, tip_x, tip_x - 0.8]
		# Lower titanium rail (chamfered muzzle tip)
		body += '<path d="M 33.0 37.8 L %.2f 37.4 L %.2f 35.6 L %.2f 34.2 L 33.0 34.2 Z" fill="url(#br)" stroke="#080C14" stroke-width="0.75"/>' % [tip_x - 2.0, tip_x, tip_x - 0.8]
		# Razor-straight electric cyan magnetic rail line inside the black split channel
		body += '<rect x="34.5" y="31.05" width="%.2f" height="1.9" rx="0.9" fill="%s"/>' % [tip_x - 35.2, accent]
		body += '<rect x="35.0" y="31.55" width="%.2f" height="0.9" rx="0.45" fill="%s"/>' % [tip_x - 36.2, "#FFFFFF" if lv >= 3 else core]
		if lv >= 2:
			# Crisp negative-space precision vent cut on each rail
			var vx := tip_x - 9.0
			body += '<rect x="%.2f" y="26.4" width="1.6" height="3.2" fill="#080C14"/>' % vx
			body += '<rect x="%.2f" y="34.4" width="1.6" height="3.2" fill="#080C14"/>' % vx
		if lv >= 3:
			# Crisp luminous rail-tip energy highlights
			body += '<line x1="%.2f" y1="26.8" x2="%.2f" y2="28.2" stroke="%s" stroke-width="1.15" stroke-linecap="round"/>' % [tip_x - 4.2, tip_x - 0.4, core]
			body += '<line x1="%.2f" y1="37.2" x2="%.2f" y2="35.8" stroke="%s" stroke-width="1.15" stroke-linecap="round"/>' % [tip_x - 4.2, tip_x - 0.4, core]

	return _rasterize_svg(key, _svg_wrap(body), SPRITE_SUPERSAMPLE)

# ==============================================================================
# LAYER 2/3 (SLOW): Minimalist Counter-Rotating Concentric Rings + Faceted Cryo Crystal
# ==============================================================================

static func get_slow_outer_ring_texture(level: int) -> Texture2D:
	var lv := clampi(level, 1, 3)
	var key := "slow_outer_ring_lv%d" % lv
	if _cache.has(key):
		return _cache[key]

	var body := ""
	var r := 16.0
	# 3 clean architectural titanium-white + ice-cyan arcs
	for i in range(3):
		var base_deg := float(i) * 120.0 - 90.0
		var p := _arc_path(32.0, 32.0, r, base_deg - 44.0, base_deg + 44.0)
		body += '<path d="%s" fill="none" stroke="#DCE7F3" stroke-width="1.8" stroke-linecap="round"/>' % p
		var p_in := _arc_path(32.0, 32.0, r - 1.15, base_deg - 38.0, base_deg + 38.0)
		body += '<path d="%s" fill="none" stroke="#67E8F9" stroke-width="0.9" stroke-opacity="0.92" stroke-linecap="round"/>' % p_in
		# Inward precision pointer notch at arc midpoint
		var a := deg_to_rad(base_deg)
		var x0 := 32.0 + cos(a) * (r - 1.4)
		var y0 := 32.0 + sin(a) * (r - 1.4)
		var x1 := 32.0 + cos(a) * (r - 4.0)
		var y1 := 32.0 + sin(a) * (r - 4.0)
		body += '<line x1="%.2f" y1="%.2f" x2="%.2f" y2="%.2f" stroke="#ECFEFF" stroke-width="1.15" stroke-linecap="round"/>' % [x0, y0, x1, y1]

	if lv >= 2:
		# Subtle outer aurora-violet companion arcs cleanly separated from Lv2/Lv3 upgrade rings
		for i in range(3):
			var base_deg := float(i) * 120.0 - 30.0
			var p2 := _arc_path(32.0, 32.0, 18.0, base_deg - 20.0, base_deg + 20.0)
			body += '<path d="%s" fill="none" stroke="#A78BFA" stroke-width="0.9" stroke-opacity="0.82" stroke-linecap="round"/>' % p2

	if lv >= 3:
		# 3 floating miniature diamond crystal satellites locked in the 3 ring gaps
		for i in range(3):
			var a := deg_to_rad(float(i) * 120.0 - 30.0)
			var sx := 32.0 + cos(a) * 16.0
			var sy := 32.0 + sin(a) * 16.0
			body += '<polygon points="%.2f,%.2f %.2f,%.2f %.2f,%.2f %.2f,%.2f" fill="#ECFEFF" stroke="#67E8F9" stroke-width="0.6"/>' % [
				sx, sy - 2.3, sx + 2.0, sy, sx, sy + 2.3, sx - 2.0, sy
			]

	return _rasterize_svg(key, _svg_wrap(body), SPRITE_SUPERSAMPLE)

static func get_slow_inner_ring_texture(level: int) -> Texture2D:
	var lv := clampi(level, 1, 3)
	var key := "slow_inner_ring_lv%d" % lv
	if _cache.has(key):
		return _cache[key]

	var body := ""
	var r := 11.2
	body += '<circle cx="32" cy="32" r="%.2f" fill="none" stroke="#A78BFA" stroke-width="1.05" stroke-opacity="0.72"/>' % r
	for i in range(2):
		var base_deg := float(i) * 180.0
		var p := _arc_path(32.0, 32.0, r, base_deg - 32.0, base_deg + 32.0)
		body += '<path d="%s" fill="none" stroke="#67E8F9" stroke-width="1.55" stroke-linecap="round"/>' % p
	if lv >= 3:
		for i in range(2):
			var base_deg := float(i) * 180.0 + 90.0
			var p := _arc_path(32.0, 32.0, r, base_deg - 16.0, base_deg + 16.0)
			body += '<path d="%s" fill="none" stroke="#ECFEFF" stroke-width="1.2" stroke-linecap="round"/>' % p

	return _rasterize_svg(key, _svg_wrap(body), SPRITE_SUPERSAMPLE)

static func get_slow_core_texture(level: int) -> Texture2D:
	var lv := clampi(level, 1, 3)
	var key := "slow_core_lv%d" % lv
	if _cache.has(key):
		return _cache[key]

	var s := 7.8 + float(lv - 1) * 0.85
	var w := s * 0.72
	var body := """
	<defs>
		<radialGradient id="cg" cx="50%" cy="50%" r="50%">
			<stop offset="0%" stop-color="#67E8F9" stop-opacity="0.34"/>
			<stop offset="65%" stop-color="#A78BFA" stop-opacity="0.14"/>
			<stop offset="100%" stop-color="#A78BFA" stop-opacity="0.0"/>
		</radialGradient>
	</defs>
	"""
	body += '<circle cx="32" cy="32" r="12.5" fill="url(#cg)"/>'

	if lv >= 2:
		# Crisp secondary diagonal crystal star facets behind primary diamond
		var d := s * 0.54
		body += '<polygon points="%.2f,%.2f %.2f,%.2f %.2f,%.2f %.2f,%.2f" fill="#A78BFA" fill-opacity="0.82" stroke="#ECFEFF" stroke-width="0.5"/>' % [
			32.0 - d, 32.0 - d,
			32.0 + d, 32.0 - d,
			32.0 + d, 32.0 + d,
			32.0 - d, 32.0 + d
		]

	# Primary 4-facet geometric ice rhombus (clean Bauhaus flat-faceted crystal)
	body += '<polygon points="32,%.2f %.2f,32 32,32" fill="#ECFEFF"/>' % [32.0 - s, 32.0 - w]
	body += '<polygon points="32,%.2f %.2f,32 32,32" fill="#67E8F9"/>' % [32.0 - s, 32.0 + w]
	body += '<polygon points="32,%.2f %.2f,32 32,32" fill="#A78BFA"/>' % [32.0 + s, 32.0 - w]
	body += '<polygon points="32,%.2f %.2f,32 32,32" fill="#7C3AED"/>' % [32.0 + s, 32.0 + w]
	body += '<polygon points="32,%.2f %.2f,32 32,%.2f %.2f,32" fill="none" stroke="#FFFFFF" stroke-width="0.75" stroke-opacity="0.88"/>' % [32.0 - s, 32.0 + w, 32.0 + s, 32.0 - w]

	# Incandescent inner crystal heart
	var ih := s * (0.48 if lv >= 3 else 0.36)
	var iw := w * (0.48 if lv >= 3 else 0.36)
	body += '<polygon points="32,%.2f %.2f,32 32,%.2f %.2f,32" fill="#FFFFFF" fill-opacity="%s"/>' % [
		32.0 - ih, 32.0 + iw, 32.0 + ih, 32.0 - iw, "0.98" if lv >= 3 else "0.86"
	]

	return _rasterize_svg(key, _svg_wrap(body), SPRITE_SUPERSAMPLE)

# ==============================================================================
# LAYER 4a: Minimalist Precision Viewfinder Tower Slots
# ==============================================================================

static func get_slot_texture(state: String) -> Texture2D:
	var key := "slot_%s" % state
	if _cache.has(key):
		return _cache[key]

	var body := ""
	if state == "occupied":
		# Ultra-clean recessed hairline ring beneath deployed tower
		body += '<circle cx="32" cy="32" r="21.5" fill="none" stroke="#475569" stroke-width="0.8" stroke-opacity="0.24"/>'
		return _rasterize_svg(key, _svg_wrap(body), SPRITE_SUPERSAMPLE)

	var bracket_col := "#64748B"
	var bracket_op := 0.58
	var ring_col := "#38BDF8"
	var ring_op := 0.22
	var dot_col := "#38BDF8"
	var dot_op := 0.48
	var ring_r := 9.2
	var stroke_w := 1.45

	match state:
		"hover":
			bracket_col = "#38BDF8"
			bracket_op = 0.90
			ring_col = "#38BDF8"
			ring_op = 0.52
			dot_col = "#E0F2FE"
			dot_op = 0.88
			ring_r = 10.8
			stroke_w = 1.6
		"build":
			bracket_col = "#2DD4BF"
			bracket_op = 0.84
			ring_col = "#2DD4BF"
			ring_op = 0.46
			dot_col = "#99F6E4"
			dot_op = 0.82
			ring_r = 11.4
			stroke_w = 1.65
		"build_hover":
			bracket_col = "#5EEAD4"
			bracket_op = 1.0
			ring_col = "#5EEAD4"
			ring_op = 0.85
			dot_col = "#FFFFFF"
			dot_op = 1.0
			ring_r = 12.6
			stroke_w = 1.85
			body += '<circle cx="32" cy="32" r="19.0" fill="#2DD4BF" fill-opacity="0.07"/>'
			body += '<circle cx="32" cy="32" r="6.4" fill="none" stroke="#99F6E4" stroke-width="0.85" stroke-opacity="0.65"/>'

	# Clean 4-corner slender L-shaped viewfinder brackets (negative-space architectural frame)
	var b := 18.8
	var arm := 6.2
	for sx: float in [-1.0, 1.0]:
		for sy: float in [-1.0, 1.0]:
			var cx := 32.0 + sx * b
			var cy := 32.0 + sy * b
			body += '<path d="M %.2f %.2f L %.2f %.2f L %.2f %.2f" fill="none" stroke="%s" stroke-width="%.2f" stroke-opacity="%.2f" stroke-linecap="square" stroke-linejoin="miter"/>' % [
				cx - sx * arm, cy, cx, cy, cx, cy - sy * arm, bracket_col, stroke_w, bracket_op
			]

	# Minimalist center hairline ring & precision anchor dot
	body += '<circle cx="32" cy="32" r="%.2f" fill="none" stroke="%s" stroke-width="0.95" stroke-opacity="%.2f"/>' % [ring_r, ring_col, ring_op]
	body += '<circle cx="32" cy="32" r="1.85" fill="%s" fill-opacity="%.2f"/>' % [dot_col, dot_op]

	return _rasterize_svg(key, _svg_wrap(body), SPRITE_SUPERSAMPLE)

# ==============================================================================
# LAYER 4b: Minimalist Projectiles & Crisp Geometric Muzzle Flash
# ==============================================================================

static func get_bullet_texture(tower_type: String) -> Texture2D:
	var key := "bullet_%s" % tower_type
	if _cache.has(key):
		return _cache[key]

	var body := ""
	match tower_type:
		"rapid":
			# Slender molten-amber light needle (48x48 logical)
			body += '<polygon points="10,24 26,22.2 38,24 26,25.8" fill="#FBBF24"/>'
			body += '<polygon points="15,24 27,23.1 36,24 27,24.9" fill="#FEF3C7"/>'
			body += '<circle cx="34.5" cy="24" r="1.2" fill="#FFFFFF"/>'
		"slow":
			# Clean 4-facet diamond ice crystal
			body += '<polygon points="24,16.5 18.5,24 24,24" fill="#ECFEFF"/>'
			body += '<polygon points="24,16.5 29.5,24 24,24" fill="#67E8F9"/>'
			body += '<polygon points="24,31.5 18.5,24 24,24" fill="#A78BFA"/>'
			body += '<polygon points="24,31.5 29.5,24 24,24" fill="#7C3AED"/>'
			body += '<polygon points="24,16.5 29.5,24 24,31.5 18.5,24" fill="none" stroke="#FFFFFF" stroke-width="0.75" stroke-opacity="0.9"/>'
			body += '<polygon points="24,20.8 26.4,24 24,27.2 21.6,24" fill="#FFFFFF" fill-opacity="0.95"/>'
		_:
			# Streamlined electric cyan-white energy capsule shuttle
			body += '<rect x="14.5" y="21.0" width="19.0" height="6.0" rx="3.0" fill="#38BDF8"/>'
			body += '<rect x="17.8" y="22.4" width="13.2" height="3.2" rx="1.6" fill="#E0F2FE"/>'
			body += '<rect x="21.5" y="23.2" width="8.0" height="1.6" rx="0.8" fill="#FFFFFF"/>'

	return _rasterize_svg(key, _svg_wrap(body, 48, 48), SPRITE_SUPERSAMPLE)

static func get_flash_texture(tower_type: String) -> Texture2D:
	var key := "flash_%s" % tower_type
	if _cache.has(key):
		return _cache[key]

	var accent := _accent_hex(tower_type)
	var core := _core_hex(tower_type)
	var body := """
	<defs>
		<radialGradient id="fg" cx="50%%" cy="50%%" r="50%%">
			<stop offset="0%%" stop-color="%s" stop-opacity="0.95"/>
			<stop offset="45%%" stop-color="%s" stop-opacity="0.45"/>
			<stop offset="100%%" stop-color="%s" stop-opacity="0.0"/>
		</radialGradient>
	</defs>
	""" % [core, accent, accent]

	if tower_type == "slow":
		# Crisp expanding cryo aurora pulse ring
		body += '<circle cx="16" cy="16" r="11.5" fill="none" stroke="%s" stroke-width="1.6" stroke-opacity="0.9"/>' % accent
		body += '<circle cx="16" cy="16" r="7.5" fill="url(#fg)"/>'
	else:
		# Crisp 4-point geometric muzzle star flash
		body += '<circle cx="16" cy="16" r="10.0" fill="url(#fg)"/>'
		body += '<polygon points="16,4 17.8,14.2 28,16 17.8,17.8 16,28 14.2,17.8 4,16 14.2,14.2" fill="%s"/>' % core
		body += '<circle cx="16" cy="16" r="2.6" fill="#FFFFFF"/>'

	return _rasterize_svg(key, _svg_wrap(body, 32, 32), SPRITE_SUPERSAMPLE)

# ==============================================================================
# LAYER 4c: Crisp 32x32 Minimalist Build Dock Miniature Icons (128x128 @ 2x)
# ==============================================================================

static func get_ui_icon_texture(tower_type: String) -> Texture2D:
	var key := "ui_icon_%s" % tower_type
	if _cache.has(key):
		return _cache[key]

	var defs := """
	<defs>
		<linearGradient id="ob" x1="0%" y1="0%" x2="0%" y2="100%">
			<stop offset="0%" stop-color="#1A263C"/>
			<stop offset="100%" stop-color="#0E1525"/>
		</linearGradient>
		<linearGradient id="ti" x1="0%" y1="0%" x2="0%" y2="100%">
			<stop offset="0%" stop-color="#EEF4FA"/>
			<stop offset="100%" stop-color="#94A3B8"/>
		</linearGradient>
	</defs>
	"""
	var body := defs

	match tower_type:
		"rapid":
			# Circular obsidian base + angled -38 deg twin-needle turret + amber crescent
			body += '<circle cx="32" cy="34" r="19.0" fill="url(#ob)" stroke="#475569" stroke-width="1.5"/>'
			body += '<g transform="translate(32, 34) rotate(-38) translate(-32, -32)">'
			# Twin parallel slender needles
			body += '<rect x="33" y="25.8" width="23.5" height="2.6" rx="0.8" fill="url(#ti)" stroke="#080C14" stroke-width="0.7"/>'
			body += '<rect x="52.5" y="25.9" width="3.8" height="2.4" rx="0.5" fill="#FBBF24"/>'
			body += '<rect x="33" y="35.6" width="23.5" height="2.6" rx="0.8" fill="url(#ti)" stroke="#080C14" stroke-width="0.7"/>'
			body += '<rect x="52.5" y="35.7" width="3.8" height="2.4" rx="0.5" fill="#FBBF24"/>'
			# Streamlined wedge turret
			body += '<path d="M 28.5 21.0 L 36.2 23.0 Q 38.0 23.8 38.0 25.6 L 38.0 38.4 Q 38.0 40.2 36.2 41.0 L 28.5 43.0 A 11.0 11.0 0 1 1 28.5 21.0 Z" fill="url(#ti)" stroke="#080C14" stroke-width="1.1"/>'
			body += '<rect x="30.2" y="30.8" width="8.0" height="2.4" rx="0.8" fill="#080C14"/>'
			body += '<path d="%s" fill="none" stroke="#080C14" stroke-width="3.6" stroke-linecap="round"/>' % _arc_path(28.5, 32.0, 7.0, 118.0, 242.0)
			body += '<path d="%s" fill="none" stroke="#FBBF24" stroke-width="2.2" stroke-linecap="round"/>' % _arc_path(28.5, 32.0, 7.0, 124.0, 236.0)
			body += '</g>'
		"slow":
			# Hexagonal obsidian base + clean concentric rings + crisp diamond ice crystal
			body += '<path d="M 22.0 13.5 L 42.0 13.5 L 52.0 32.0 L 42.0 50.5 L 22.0 50.5 L 12.0 32.0 Z" fill="url(#ob)" stroke="#526282" stroke-width="1.5"/>'
			for i in range(3):
				var base_deg := float(i) * 120.0 - 90.0
				body += '<path d="%s" fill="none" stroke="#E2E8F0" stroke-width="2.0" stroke-linecap="round"/>' % _arc_path(32.0, 32.0, 16.5, base_deg - 42.0, base_deg + 42.0)
			body += '<circle cx="32" cy="32" r="11.5" fill="none" stroke="#A78BFA" stroke-width="1.35" stroke-opacity="0.88"/>'
			body += '<polygon points="32,22.2 25.0,32 32,32" fill="#ECFEFF"/>'
			body += '<polygon points="32,22.2 39.0,32 32,32" fill="#67E8F9"/>'
			body += '<polygon points="32,41.8 25.0,32 32,32" fill="#A78BFA"/>'
			body += '<polygon points="32,41.8 39.0,32 32,32" fill="#7C3AED"/>'
			body += '<polygon points="32,22.2 39.0,32 32,41.8 25.0,32" fill="none" stroke="#FFFFFF" stroke-width="0.9"/>'
		_:
			# Rounded octagon base + angled -38 deg split-rail cannon
			body += '<path d="M 23.0 14.0 L 41.0 14.0 L 51.0 24.0 L 51.0 42.0 L 41.0 52.0 L 23.0 52.0 L 13.0 42.0 L 13.0 24.0 Z" fill="url(#ob)" stroke="#4B5E78" stroke-width="1.5"/>'
			body += '<g transform="translate(31, 34) rotate(-38) translate(-32, -32)">'
			body += '<rect x="34" y="29.0" width="22.5" height="6.0" fill="#070B12"/>'
			body += '<path d="M 33 25.5 L 55.5 26.0 L 57.5 28.0 L 56.5 29.6 L 33 29.6 Z" fill="url(#ti)" stroke="#080C14" stroke-width="0.85"/>'
			body += '<path d="M 33 38.5 L 55.5 38.0 L 57.5 36.0 L 56.5 34.4 L 33 34.4 Z" fill="url(#ti)" stroke="#080C14" stroke-width="0.85"/>'
			body += '<rect x="34.5" y="30.8" width="22.0" height="2.4" rx="1.1" fill="#38BDF8"/>'
			body += '<rect x="35.5" y="31.4" width="20.0" height="1.2" rx="0.6" fill="#E0F2FE"/>'
			body += '<path d="M 21.5 21.5 L 35.8 21.5 L 39.8 25.2 L 39.8 38.8 L 35.8 42.5 L 21.5 42.5 L 18.2 38.5 L 18.2 25.5 Z" fill="url(#ti)" stroke="#080C14" stroke-width="1.15"/>'
			body += '<rect x="22.8" y="28.6" width="14.5" height="6.8" rx="1.8" fill="#080C14"/>'
			body += '<rect x="24.6" y="30.3" width="10.9" height="3.4" rx="1.2" fill="#38BDF8"/>'
			body += '</g>'

	return _rasterize_svg(key, _svg_wrap(body), ICON_SUPERSAMPLE)
