import {Bell, Search} from 'lucide-react';

export default function Navbar({ activePage = 'Overview', user, onLogout }){
    return(
        <header className="navbar">
            <div>
                <span className="breadcrumb">Workspace /</span>
                <strong>{activePage}</strong>
            </div>

            <div className="navbar-right">
                <div className="search-box">
                    <Search size={17}/>
                    <input placeholder = "Search anything ..."/>
                </div>

                <button className="icon-button" aria-label="Notifications unavailable" disabled title="Notifications are not connected">
                    <Bell size={19}/>
                </button>

                <div className="profile">
                    <div className="avatar">{(user?.displayName || user?.email || 'U').slice(0, 2).toUpperCase()}</div>

                    <div className="profile-info">
                        <strong>{user?.displayName || user?.email || 'Nitisara user'}</strong>
                        <span>{user?.roles?.join(' · ') || 'No assigned role'}</span>
                    </div>
                    <button className="logout-button" onClick={onLogout} aria-label="Sign out">Sign out</button>
                </div>
            </div>
        </header>
    );
}
