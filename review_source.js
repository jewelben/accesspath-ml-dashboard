'use strict';

window.pagesReviewSource = slides => {
 const api=window.accesspathApi;
 const path=slide=>'/api/study/slides/'+encodeURIComponent(slide.id);
 return {
  remote:true, slides,
  preview:slide=>api.image(path(slide)+'/preview'),
  thumbnail:slide=>api.image(path(slide)+'/thumbnail'),
  contours:slide=>api.json(path(slide)+'/annotations'),
  grid:(slide,model)=>api.json(path(slide)+'/grid/'+encodeURIComponent(model)),
 };
};
