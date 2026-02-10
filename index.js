const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY || 'sk_test_placeholder');

const app = express();
const PORT = process.env.PORT || 3008;
const DB_FILE = path.join(__dirname, 'data.json');

function loadDB() {
    try { return JSON.parse(fs.readFileSync(DB_FILE, 'utf8')); }
    catch { return { accounts: [], recommendations: [], users: {}, settings: {} }; }
}
function saveDB(db) { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }

// Generate realistic cloud cost data
function generateCloudData() {
    return {
        accounts: [
            { id: 'acc_1', name: 'Production AWS', provider: 'aws', region: 'us-east-1', spend: 8420, status: 'healthy', resources: 47, lastScan: new Date().toISOString() },
            { id: 'acc_2', name: 'Staging GCP', provider: 'gcp', region: 'us-central1', spend: 2180, status: 'warning', resources: 23, lastScan: new Date().toISOString() },
            { id: 'acc_3', name: 'Dev Azure', provider: 'azure', region: 'eastus', spend: 2247, status: 'healthy', resources: 31, lastScan: new Date().toISOString() }
        ],
        recommendations: [
            { id: 'rec_1', type: 'critical', title: 'Terminate Orphaned EBS Volumes', description: '3 unattached volumes in us-east-1 accumulating $180/mo', savings: 180, provider: 'aws', region: 'us-east-1', resourceType: 'ebs', action: 'terminate' },
            { id: 'rec_2', type: 'warning', title: 'Right-Size EC2 Instance', description: 't3.xlarge running at 8% CPU - downsize to t3.medium', savings: 245, provider: 'aws', region: 'us-east-1', resourceType: 'ec2', action: 'resize' },
            { id: 'rec_3', type: 'info', title: 'Schedule Off-Hours Scaling', description: 'Dev environment can shutdown 7PM-7AM weekdays', savings: 380, provider: 'aws', region: 'us-east-1', resourceType: 'schedule', action: 'schedule' },
            { id: 'rec_4', type: 'warning', title: 'Delete Unused RDS Snapshots', description: '14 manual snapshots older than 90 days', savings: 120, provider: 'aws', region: 'us-east-1', resourceType: 'rds', action: 'delete' },
            { id: 'rec_5', type: 'info', title: 'Convert to Spot Instances', description: 'Batch processing jobs are spot-eligible', savings: 560, provider: 'aws', region: 'us-east-1', resourceType: 'ec2', action: 'spot' },
            { id: 'rec_6', type: 'critical', title: 'Remove Unused Elastic IPs', description: '2 EIPs not associated with instances', savings: 48, provider: 'aws', region: 'us-east-1', resourceType: 'eip', action: 'release' },
            { id: 'rec_7', type: 'warning', title: 'Right-Size GCE Machine', description: 'n1-standard-4 running at 5% - n1-standard-1 sufficient', savings: 185, provider: 'gcp', region: 'us-central1', resourceType: 'gce', action: 'resize' },
            { id: 'rec_8', type: 'info', title: 'Lifecycle Policy on S3', description: 'Enable auto-delete for objects older than 30 days', savings: 95, provider: 'aws', region: 'us-east-1', resourceType: 's3', action: 'policy' }
        ],
        services: [
            { name: 'EC2', percent: 45, spend: 5792 },
            { name: 'RDS', percent: 20, spend: 2574 },
            { name: 'S3', percent: 15, spend: 1931 },
            { name: 'Lambda', percent: 10, spend: 1287 },
            { name: 'CloudFront', percent: 5, spend: 644 },
            { name: 'Other', percent: 5, spend: 644 }
        ],
        monthlySpend: 12847,
        potentialSavings: 4368,
        forecast30days: 11200,
        idleResources: 7,
        weeklyTrend: [
            { week: 'Week 1', actual: 3200, baseline: 4800 },
            { week: 'Week 2', actual: 3100, baseline: 4700 },
            { week: 'Week 3', actual: 2950, baseline: 4650 },
            { week: 'Week 4', actual: 2850, baseline: 4600 }
        ]
    };
}

app.use(express.json());
app.use(express.static('public'));

// API: Get dashboard data
app.get('/api/dashboard', (req, res) => {
    res.json(generateCloudData());
});

// API: Get recommendations
app.get('/api/recommendations', (req, res) => {
    const db = loadDB();
    const recommendations = db.recommendations || generateCloudData().recommendations;
    res.json({ recommendations, totalSavings: recommendations.reduce((sum, r) => sum + r.savings, 0) });
});

// API: Apply recommendation
app.post('/api/recommendations/:id/apply', (req, res) => {
    const { id } = req.params;
    const db = loadDB();
    const rec = db.recommendations?.find(r => r.id === id);
    
    if (rec) {
        rec.applied = true;
        rec.appliedAt = new Date().toISOString();
        saveDB(db);
    }
    
    res.json({ success: true, message: `Applied: ${rec?.title}` });
});

// API: Add cloud account
app.post('/api/accounts', (req, res) => {
    const { provider, name, accessKey, secretKey } = req.body;
    
    if (!name || !provider) {
        return res.status(400).json({ error: 'name and provider required' });
    }
    
    const db = loadDB();
    const account = {
        id: crypto.randomBytes(8).toString('hex'),
        name,
        provider,
        status: 'pending',
        spend: 0,
        resources: 0,
        created: new Date().toISOString()
    };
    
    db.accounts = db.accounts || [];
    db.accounts.push(account);
    saveDB(db);
    
    res.json({ success: true, account });
});

// API: Get accounts
app.get('/api/accounts', (req, res) => {
    const data = generateCloudData();
    res.json({ accounts: data.accounts });
});

// API: Scan account
app.post('/api/accounts/:id/scan', (req, res) => {
    const { id } = req.params;
    // Simulate scan
    res.json({ success: true, message: 'Scan started', accountId: id });
});

// API: Generate report
app.get('/api/reports/:type', (req, res) => {
    const { type } = req.params;
    const data = generateCloudData();
    
    res.json({
        type,
        generated: new Date().toISOString(),
        summary: {
            totalSpend: data.monthlySpend,
            savings: data.potentialSavings,
            topRecommendations: data.recommendations.slice(0, 5)
        }
    });
});

// API: Forecast
app.get('/api/forecast', (req, res) => {
    const data = generateCloudData();
    res.json({
        predicted30days: data.forecast30days,
        predicted90days: Math.round(data.forecast30days * 3 * 0.95),
        trend: 'decreasing',
        confidence: 0.87,
        factors: [
            { name: 'Scheduled off-hours', impact: -380 },
            { name: 'Rightsizing', impact: -430 },
            { name: 'Orphan cleanup', impact: -228 }
        ]
    });
});

// API: Stripe checkout
app.post('/api/create-checkout', async (req, res) => {
    try {
        const session = await stripe.checkout.sessions.create({
            payment_method_types: ['card'],
            line_items: [{
                price_data: {
                    currency: 'usd',
                    product_data: { name: 'CloudCost Optimizer - Growth Plan' },
                    unit_amount: 14900,
                },
                quantity: 1,
            }],
            mode: 'payment',
            success_url: '/dashboard?success=true',
            cancel_url: '/dashboard?canceled=true',
        });
        res.json({ url: session.url });
    } catch (e) {
        res.json({ url: '/dashboard?demo=true' });
    }
});

app.listen(PORT, () => {
    console.log(`💰 CloudCost Optimizer on port ${PORT}`);
});
