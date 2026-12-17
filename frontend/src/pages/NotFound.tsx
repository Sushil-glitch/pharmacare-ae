import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button, EmptyState } from '@/components/ui';

export default function NotFound() {
  return (
    <EmptyState
      className="py-24"
      icon={<Compass className="h-5 w-5" />}
      title="Page not found"
      description="The page you're looking for doesn't exist or has moved."
      action={<Link to="/"><Button variant="primary">Go to home</Button></Link>}
    />
  );
}
