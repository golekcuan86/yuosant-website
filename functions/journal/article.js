// URL artikel lama /journal/article?id=<slug> → URL statis permanen /journal/<slug> (301).
// Slug yang tidak ada akan dijawab 404 asli oleh journal/404.html.
export async function onRequestGet({ request, next }) {
  const url = new URL(request.url);
  const id = (url.searchParams.get('id') || '').trim().toLowerCase();
  if (/^[a-z0-9-]{1,120}$/.test(id)) {
    return Response.redirect(`${url.origin}/journal/${id}`, 301);
  }
  return next();
}
