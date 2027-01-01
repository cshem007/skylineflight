import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
const here = import.meta.url;      // built files live in /assets, this one in /src: the decoder is one floor up in both (public/draco)
/** Opens compressed 3D files with our own copy of the decoder, so nothing is asked from another company. */
export const draco = () => new DRACOLoader().setDecoderPath(new URL('../draco/', here).href);
