let streetViewWindow: Window | null = null

export function openStreetView(lat: number, lng: number) {
  const url = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${lat},${lng}`

  if (streetViewWindow && !streetViewWindow.closed) {
    streetViewWindow.location.href = url
    streetViewWindow.focus()
  } else {
    streetViewWindow = window.open(
      url,
      'rideplanner_streetview',
      'width=1000,height=700,menubar=no,toolbar=no,location=no,status=no,resizable=yes,scrollbars=yes'
    )
    streetViewWindow?.focus()
  }
}
