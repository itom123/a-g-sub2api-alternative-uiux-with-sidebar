import autoprefixer from 'autoprefixer'
import tailwindcss from 'tailwindcss'
import hoverless from './postcss.hoverless.js'

export default {
  plugins: [tailwindcss, autoprefixer, hoverless]
}
