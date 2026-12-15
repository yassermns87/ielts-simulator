import { Link } from 'react-router';

export function NotFound() {
  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold">Page not found</h1>
      <p className="mt-2 text-muted">This test or section does not exist.</p>
      <Link to="/" className="mt-4 inline-block text-accent underline">Back to tests</Link>
    </div>
  );
}
