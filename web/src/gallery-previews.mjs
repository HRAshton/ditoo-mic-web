/** Release disconnected preview resources even when animation is paused. */
export function prunePreviews(previews){
  for(const preview of previews)if(!preview.canvas.isConnected)previews.delete(preview);
}
