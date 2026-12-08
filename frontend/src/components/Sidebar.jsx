import {
    LayoutDashboard,
    Package,
    Truck,
    BarChart3,
    Bot,
    Settings,
    Boxes,
    Activity
} from 'lucide-react';

const navigation  = [
    {label : 'Overview', icon: LayoutDashboard},
    {label : 'Inventory', icon: Package},
    {label : 'Shipments', icon: Truck},
    {label: 'Analytics', icon: BarChart3},
    {label: 'AI Assistant', icon: Bot}
];

export default function Sidebar() {
    return (
        <aside className = "sidebar">
            <div className = "brand">
                <div className = "brand-icon">
                    <Boxes size ={23}/>
                </div>

            <div>
                <h2> SupplyChain AI </h2>
                <span> INTELLIGENCE PLATFROM </span>
            </div>
        </div>

        <div className = "nav-section">
            <p className = "nav-heading">WORKSPACE</p>

            {navigation.map(({label, icon: Icon}) =>(
                <button
                    className = {`nav-item ${label == 'Overview'?'active':''}`}
                    key={label}
                >
                    <Icon size={19}/>
                    <span>{label}</span>
                </button>

            ))}
        </div>

        <div className = "sidebar-bottom">
            <div className = "system-staus">
                <Activity size={17}/>
                <div>
                    <strong> System operational </strong>
                    <span> All services running</span>
                </div>
            </div>

            <button className = "nav-item">
                <Settings size={19}/>
                <span>Settings</span>
            </button>
        </div>
    </aside>

    );
}
