// Will use this file to display inventory, shipments, alerts and delivery statistics.

export default function StatCard({
    title,
    value,
    change,
    description,
    icon: Icon,
}) {
    return (
        <div className = "stat-card">
            <div className = "stat-top">
                <span>{title}</span>

                <div className="stat-icon">
                    <Icon size={20}/>
                </div>
            </div>

            <h2>{value}</h2>

            <div className="stat-bottom">
                <span className="stat-change">{change}</span>
                <span>{description}</span>
            </div>
        </div>
    );
    
}