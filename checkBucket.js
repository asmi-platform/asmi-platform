import * as dotenv from 'dotenv';
dotenv.config();

import { supabase } from './api/config/supabase.js';

async function testBucket() {
    const { data, error } = await supabase.storage.listBuckets();
    if (error) {
        console.error("Error listing buckets:", error);
    } else {
        console.log("Current Buckets in Project:");
        console.log(data.map(b => b.name));
    }
}

testBucket();
