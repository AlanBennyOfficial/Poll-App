require('dotenv').config({ path: '.env.local' });
const { createClient } = require('@supabase/supabase-js')

async function testConnection() {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) {
        console.error("Missing keys");
        process.exit(1);
    }

    const supabase = createClient(url, key);
    const results = [];

    for (const table of ['sessions', 'questions', 'responses']) {
        const { data, error } = await supabase.from(table).select('*').limit(1);
        const valid = !error;
        results.push({ table, success: valid, error: error?.message });
    }

    console.log(JSON.stringify(results, null, 2));
}

testConnection();
