import { Link } from 'react-router-dom'
import { ArrowLeft, ArrowRight, FolderOpen, Sparkles } from 'lucide-react'
import { Logo } from '../components/Common'

export function NotFoundPage() {
  return (
    <div className="not-found-page">
      <div className="login-aurora" aria-hidden="true">
        <span className="login-orb login-orb-a" />
        <span className="login-orb login-orb-b" />
        <span className="login-orb login-orb-c" />
        <span className="login-grid" />
      </div>

      <div className="not-found-card">
        <Logo size="lg" />
        <span className="eyebrow">
          <Sparkles size={14} />
          Off the star chart
        </span>
        <h1>
          404
          <span className="text-gradient"> · object not found</span>
        </h1>
        <p>
          This route does not map to an Object3 Studio view. Head back to your workspace and keep
          the objects in orbit.
        </p>
        <div className="not-found-actions">
          <Link className="btn btn-primary" to="/app/overview">
            <FolderOpen size={16} />
            Open workspace
          </Link>
          <Link className="btn btn-outline" to="/">
            <ArrowLeft size={16} />
            Entry screen
          </Link>
        </div>
        <Link className="text-link" to="/app/files">
          Or browse objects <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  )
}
