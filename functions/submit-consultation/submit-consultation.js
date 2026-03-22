const nodemailer = require('nodemailer');

exports.handler = async (event, context) => {
  // Only allow POST requests
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  try {
    const data = JSON.parse(event.body);
    const { name, email, phone, company, subject, message } = data;

    // 1. Store in Supabase
    // We use the REST API directly to avoid pulling in the whole @supabase/supabase-js SDK if possible,
    // but for simplicity and reliability in this environment, we'll assume the user might want a robust solution.
    // However, fetch-based REST call is cleaner for a single serverless function.

    // Netlify's Supabase integration sets SUPABASE_DATABASE_URL (postgres connection string)
    // Derive the REST API URL from it
    const dbUrl = process.env.SUPABASE_DATABASE_URL || '';
    const projectRef = dbUrl.match(/db\.([^.]+)\.supabase\.co/)?.[1];
    const supabaseUrl = projectRef ? `https://${projectRef}.supabase.co` : process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_ANON_KEY;

    const supabaseResponse = await fetch(`${supabaseUrl}/rest/v1/consultations`, {
      method: 'POST',
      headers: {
        'apikey': supabaseKey,
        'Authorization': `Bearer ${supabaseKey}`,
        'Content-Type': 'application/json',
        'Prefer': 'return=minimal'
      },
      body: JSON.stringify({
        name,
        email,
        phone,
        company,
        subject,
        message
      })
    });

    if (!supabaseResponse.ok) {
      const errorText = await supabaseResponse.text();
      console.error('Supabase error:', errorText);
      throw new Error('Failed to store data in Supabase');
    }

    // 2. Send Email via GoDaddy SMTP
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || '465'),
      secure: process.env.SMTP_PORT === '465', // true for 465, false for other ports
      auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
      },
    });

    const mailOptions = {
      from: process.env.SMTP_USER,
      to: process.env.NOTIFICATION_EMAIL,
      subject: `New Consultation Request: ${subject}`,
      text: `
        New consultation request received:

        Name: ${name}
        Email: ${email}
        Phone: ${phone || 'N/A'}
        Company: ${company || 'N/A'}
        Subject: ${subject}

        Message:
        ${message}
      `,
      html: `
        <h3>New Consultation Request</h3>
        <p><strong>Name:</strong> ${name}</p>
        <p><strong>Email:</strong> ${email}</p>
        <p><strong>Phone:</strong> ${phone || 'N/A'}</p>
        <p><strong>Company:</strong> ${company || 'N/A'}</p>
        <p><strong>Subject:</strong> ${subject}</p>
        <br>
        <p><strong>Message:</strong></p>
        <p>${message.replace(/\n/g, '<br>')}</p>
      `,
    };

    await transporter.sendMail(mailOptions);

    return {
      statusCode: 200,
      body: JSON.stringify({ message: 'Success' }),
    };
  } catch (error) {
    console.error('Function error:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({ error: error.message }),
    };
  }
};
