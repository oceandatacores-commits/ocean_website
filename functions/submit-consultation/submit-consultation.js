const nodemailer = require('nodemailer');

exports.handler = async (event, context) => {
  // CORS headers
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
  };

  // Handle preflight
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers, body: '' };
  }

  // Only allow POST requests
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: 'Method Not Allowed' };
  }

  try {
    const data = JSON.parse(event.body);
    const { name, email, phone, company, subject, message } = data;

    // --- 1. Store in Supabase ---
    let supabaseSuccess = false;
    const supabaseUrl = process.env.SUPABASE_DATABASE_URL;
    const supabaseKey = process.env.SUPABASE_ANON_KEY;

    if (supabaseUrl && supabaseKey) {
      try {
        const supabaseResponse = await fetch(`${supabaseUrl}/rest/v1/consultations`, {
          method: 'POST',
          headers: {
            'apikey': supabaseKey,
            'Authorization': `Bearer ${supabaseKey}`,
            'Content-Type': 'application/json',
            'Prefer': 'return=minimal'
          },
          body: JSON.stringify({ name, email, phone, company, subject, message })
        });

        if (!supabaseResponse.ok) {
          const errorText = await supabaseResponse.text();
          console.error('Supabase error:', errorText);
        } else {
          supabaseSuccess = true;
        }
      } catch (dbError) {
        console.error('Supabase connection error:', dbError.message);
      }
    } else {
      console.warn('Supabase not configured: SUPABASE_DATABASE_URL or SUPABASE_ANON_KEY missing');
    }

    // --- 2. Send Email via SMTP ---
    let emailSuccess = false;
    const smtpHost = process.env.SMTP_HOST;
    const smtpPort = parseInt(process.env.SMTP_PORT || '465', 10);
    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    const notificationEmail = process.env.NOTIFICATION_EMAIL;

    if (!smtpHost || !smtpUser || !smtpPass || !notificationEmail) {
      console.error('Email not configured. Missing env vars:', {
        SMTP_HOST: !!smtpHost,
        SMTP_USER: !!smtpUser,
        SMTP_PASS: !!smtpPass,
        NOTIFICATION_EMAIL: !!notificationEmail,
      });
    } else {
      try {
        const transporter = nodemailer.createTransport({
          host: smtpHost,
          port: smtpPort,
          secure: smtpPort === 465,
          auth: {
            user: smtpUser,
            pass: smtpPass,
          },
          connectionTimeout: 10000,
          greetingTimeout: 10000,
          socketTimeout: 15000,
        });

        const mailOptions = {
          from: smtpUser,
          to: notificationEmail,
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
        emailSuccess = true;
      } catch (emailError) {
        console.error('Email sending error:', emailError.message);
      }
    }

    // Return success if at least the data was stored
    if (supabaseSuccess) {
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          message: 'Success',
          emailSent: emailSuccess,
        }),
      };
    }

    // If both failed, return an error
    if (!supabaseSuccess && !emailSuccess) {
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({ error: 'Failed to process your request. Please try again later.' }),
      };
    }

    // Email sent but Supabase failed - still consider it a success from user perspective
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        message: 'Success',
        emailSent: emailSuccess,
      }),
    };
  } catch (error) {
    console.error('Function error:', error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'Failed to process your request. Please try again later.' }),
    };
  }
};
