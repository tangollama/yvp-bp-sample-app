import { BpVideoElement } from './bp-video'

if (!customElements.get('bp-video')) customElements.define('bp-video', BpVideoElement)

export { BpVideoElement }
