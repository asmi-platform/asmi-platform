import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';

const root = ReactDOM.createRoot(document.getElementById('root'));

// Telegram Web App initialize
if (window.Telegram?.WebApp) {
	window.Telegram.WebApp.ready();
	window.Telegram.WebApp.expand();
}

root.render(<React.StrictMode><App /></React.StrictMode>);
