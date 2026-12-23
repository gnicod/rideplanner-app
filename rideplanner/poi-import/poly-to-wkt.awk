# Geofabrik .poly file -> one "<role>\tPOLYGON((lon lat, ...))" line per ring, where role
# is "outer" or "hole" (a section whose name starts with "!"). Rings are closed if needed.
# Format: https://wiki.openstreetmap.org/wiki/Osmosis/Polygon_Filter_File_Format

NR == 1 { next }  # the polygon's name

/^END/ {
  if (inring) {
    if (last != first) pts = pts "," first
    print role "\t" "POLYGON((" pts "))"
    inring = 0
  }
  next
}

!inring {
  role = ($1 ~ /^!/) ? "hole" : "outer"
  inring = 1
  pts = ""
  first = ""
  next
}

NF >= 2 {
  pt = sprintf("%.7f %.7f", $1, $2)
  if (first == "") first = pt
  pts = pts (pts == "" ? "" : ",") pt
  last = pt
}
