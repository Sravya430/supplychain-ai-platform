import {Bell, Search, ChevronDown} from 'lucide-react';

export default function Navbar({ activePage = 'Overview' }){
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
                    <div className="avatar">SV</div>

                    <div className="profile-info">
                        <strong>Administrator</strong>
                        <span>Supply Chain Manager </span>
                    </div>

                    <ChevronDown size={16}/>
                </div>
            </div>
        </header>
    );
}
