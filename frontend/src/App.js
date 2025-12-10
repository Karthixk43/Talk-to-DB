import React, { useState, useRef } from 'react';
import axios from 'axios'; // Import axios
import { Mic, MicOff, Send, Upload, Database, Sparkles, AlertCircle } from 'lucide-react';

function App() {
  // State for data and UI
  const [schemaFile, setSchemaFile] = useState(null);
  const [schemaUploaded, setSchemaUploaded] = useState(false);
  const [textInput, setTextInput] = useState('');
  const [transcribedText, setTranscribedText] = useState('');
  const [sqlQuery, setSqlQuery] = useState('');
  const [queryResult, setQueryResult] = useState([]);
  const [message, setMessage] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [error, setError] = useState('');
  const [queryExecuted, setQueryExecuted] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Refs for audio recording
  const mediaRecorder = useRef(null);
  const audioChunks = useRef([]);

  // --- Handlers ---

  const handleFileChange = (event) => {
    setSchemaFile(event.target.files[0]);
  };

  const handleSchemaUpload = async () => {
    if (!schemaFile) {
      setError('Please select a schema file first.');
      return;
    }
    const formData = new FormData();
    formData.append('file', schemaFile);
    setError('');
    setIsLoading(true);

    try {
      const response = await axios.post('/api/schema', formData);
      setSchemaUploaded(true);
      setMessage(response.data.message);
      setTimeout(() => setMessage(''), 3000);
    } catch (error) {
      console.error('Error uploading schema:', error);
      handleError(error, 'Error uploading schema:');
    } finally {
      setIsLoading(false);
    }
  };

  const processQueryResponse = (response) => {
    setTranscribedText(response.data.query);
    setSqlQuery(response.data.sql_query);
    setQueryResult(response.data.result);
    setMessage(response.data.message);
    setQueryExecuted(true);
  };

  const handleError = (err, defaultMessage) => {
    console.error(defaultMessage, err);
    const errorDetail = err.response?.data?.detail || 'An unknown error occurred.';
    setError(`Error: ${errorDetail}`);
    setQueryResult([]);
    setMessage('');
    setQueryExecuted(true);
  };

  const resetStateForNewQuery = () => {
    setError('');
    setQueryExecuted(false);
    setMessage('');
    setTranscribedText('');
    setSqlQuery('');
    setQueryResult([]);
  };

  const handleTextSubmit = async () => {
    if (!textInput.trim()) {
      setError('Please enter a query.');
      return;
    }
    if (!schemaUploaded) {
      setError('Please upload a database schema first.');
      return;
    }
    resetStateForNewQuery();
    setIsLoading(true);
    
    const formData = new FormData();
    formData.append('text_query', textInput);

    try {
      const response = await axios.post('/api/query', formData);
      processQueryResponse(response);
    } catch (err) {
      handleError(err, 'Error processing text query:');
    } finally {
      setIsLoading(false);
    }
  };

  const handleStartRecording = () => {
    if (!schemaUploaded) {
      setError('Please upload a database schema first.');
      return;
    }
    resetStateForNewQuery();
    navigator.mediaDevices.getUserMedia({ audio: true })
      .then(stream => {
        mediaRecorder.current = new MediaRecorder(stream);
        mediaRecorder.current.ondataavailable = (event) => {
          audioChunks.current.push(event.data);
        };
        mediaRecorder.current.onstop = async () => {
          const audioBlob = new Blob(audioChunks.current, { type: 'audio/webm' });
          const formData = new FormData();
          formData.append('file', audioBlob, 'query.webm');
          
          setIsLoading(true);
          try {
            const response = await axios.post('/api/query', formData);
            processQueryResponse(response);
          } catch (err) {
            handleError(err, 'Error processing speech query:');
          } finally {
            setIsLoading(false);
          }
          audioChunks.current = [];
        };
        mediaRecorder.current.start();
        setIsRecording(true);
      })
      .catch(err => {
        handleError(err, 'Error accessing microphone:');
        setError('Could not access microphone. Please ensure permissions are granted.');
      });
  };

  const handleStopRecording = () => {
    mediaRecorder.current.stop();
    setIsRecording(false);
  };

  const renderResult = () => {
    if (error) {
      return (
        <div className="error-message">
          <AlertCircle className="icon" />
          <p>{error}</p>
        </div>
      );
    }
    if (!queryExecuted) {
      return <p className="placeholder-text">Submit a query to see results here.</p>;
    }
    if (queryResult.length === 0) {
        return <p className="placeholder-text">Query executed, but returned no results.</p>;
    }
    return (
      <>
        {message && <div className="success-message">{message}</div>}
        <div className="table-container">
          <table>
            <thead>
              <tr>
                {Object.keys(queryResult[0]).map(key => <th key={key}>{key}</th>)}
              </tr>
            </thead>
            <tbody>
              {queryResult.map((row, index) => (
                <tr key={index}>
                  {Object.values(row).map((value, i) => <td key={i}>{String(value)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  };

  return (
    <div className="app">
      <div className="container">
        <header className="header">
          <div className="logo-container">
            <Sparkles className="logo-icon" />
            <h1>Speech-to-SQL with Gemini</h1>
          </div>
          <p className="subtitle">Transform natural language into database queries</p>
        </header>

        <main className="main">
          {/* Schema Upload Section */}
          <section className={`card ${schemaUploaded ? 'card-success' : ''}`}>
            <div className="card-header">
              <Database className="section-icon" />
              <h2>Database Schema</h2>
            </div>
            <div className="card-content">
              <div className="upload-area">
                <input 
                  type="file" 
                  onChange={handleFileChange}
                  id="file-upload"
                  className="file-input"
                  accept=".sql"
                />
                <label htmlFor="file-upload" className="file-label">
                  <Upload size={20} />
                  <span>{schemaFile ? schemaFile.name : 'Choose schema.sql file'}</span>
                </label>
                <button 
                  onClick={handleSchemaUpload} 
                  className="btn btn-primary"
                  disabled={!schemaFile || isLoading}
                >
                  {isLoading ? 'Uploading...' : 'Upload Schema'}
                </button>
              </div>
              {schemaUploaded && (
                <div className="status-badge">
                  ✓ Schema ready
                </div>
              )}
            </div>
          </section>

          {/* Query Input Section */}
          <section className="card">
            <div className="card-header">
              <h2>Submit Your Query</h2>
            </div>
            <div className="card-content">
              <div className="query-input-container">
                <textarea 
                  rows="3"
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="e.g., Show me all expenses over 50 dollars"
                  className="textarea"
                  disabled={!schemaUploaded}
                />
                <button 
                  onClick={handleTextSubmit} 
                  className="btn btn-primary btn-with-icon"
                  disabled={!textInput.trim() || isLoading || !schemaUploaded}
                >
                  <Send size={18} />
                  {isLoading ? 'Processing...' : 'Submit Query'}
                </button>
              </div>

              <div className="divider">
                <span>OR</span>
              </div>

              <div className="voice-container">
                <button 
                  onClick={isRecording ? handleStopRecording : handleStartRecording}
                  className={`btn btn-voice ${isRecording ? 'btn-recording' : ''}`}
                  disabled={isLoading || !schemaUploaded}
                >
                  {isRecording ? (
                    <>
                      <MicOff size={20} />
                      <span>Stop Recording</span>
                    </>
                  ) : (
                    <>
                      <Mic size={20} />
                      <span>Start Voice Query</span>
                    </>
                  )}
                </button>
                {isRecording && (
                  <div className="recording-indicator">
                    <span className="recording-dot"></span>
                    Recording...
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Results Section */}
          {(queryExecuted || isLoading) && (
            <section className="card card-results">
              <div className="card-header">
                <h2>Results</h2>
              </div>
              <div className="card-content">
                {isLoading ? (
                  <div className="loading-container">
                    <div className="spinner"></div>
                    <p>Processing your query with Gemini...</p>
                  </div>
                ) : (
                  <>
                    {transcribedText && (
                      <div className="result-item">
                        <strong>Your Query:</strong>
                        <p className="query-text">{transcribedText}</p>
                      </div>
                    )}
                    {sqlQuery && (
                      <div className="result-item">
                        <strong>Generated SQL:</strong>
                        <code className="sql-code">{sqlQuery}</code>
                      </div>
                    )}
                    <div className="result-item">
                      <strong>Database Output:</strong>
                      {renderResult()}
                    </div>
                  </>
                )}
              </div>
            </section>
          )}
        </main>
      </div>

      <style jsx>{`
        * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }

        .app {
          min-height: 100vh;
          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
          padding: 20px;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', sans-serif;
        }

        .container {
          max-width: 900px;
          margin: 0 auto;
        }

        .header {
          text-align: center;
          margin-bottom: 40px;
          color: white;
        }

        .logo-container {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 12px;
          margin-bottom: 8px;
        }

        .logo-icon {
          width: 36px;
          height: 36px;
          animation: sparkle 2s ease-in-out infinite;
        }

        @keyframes sparkle {
          0%, 100% { transform: rotate(0deg) scale(1); }
          50% { transform: rotate(180deg) scale(1.1); }
        }

        .header h1 {
          font-size: 2.5rem;
          font-weight: 700;
          margin: 0;
        }

        .subtitle {
          font-size: 1.1rem;
          opacity: 0.9;
          margin-top: 8px;
        }

        .main {
          display: flex;
          flex-direction: column;
          gap: 24px;
        }

        .card {
          background: white;
          border-radius: 16px;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
          overflow: hidden;
          transition: transform 0.2s;
        }

        .card:hover {
          transform: translateY(-2px);
        }

        .card-success {
          border: 2px solid #10b981;
        }

        .card-header {
          background: linear-gradient(135deg, #f6f8fb 0%, #e9ecef 100%);
          padding: 20px 24px;
          border-bottom: 1px solid #e5e7eb;
          display: flex;
          align-items: center;
          gap: 12px;
        }

        .section-icon {
          width: 24px;
          height: 24px;
          color: #667eea;
        }

        .card-header h2 {
          font-size: 1.4rem;
          color: #1f2937;
          margin: 0;
        }

        .card-content {
          padding: 24px;
        }

        .upload-area {
          display: flex;
          gap: 12px;
          align-items: center;
          flex-wrap: wrap;
        }

        .file-input {
          display: none;
        }

        .file-label {
          flex: 1;
          min-width: 200px;
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 12px 16px;
          background: #f9fafb;
          border: 2px dashed #d1d5db;
          border-radius: 8px;
          cursor: pointer;
          transition: all 0.2s;
          font-size: 0.95rem;
          color: #6b7280;
        }

        .file-label:hover {
          border-color: #667eea;
          background: #f3f4f6;
        }

        .btn {
          padding: 12px 24px;
          border: none;
          border-radius: 8px;
          font-size: 1rem;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s;
          display: inline-flex;
          align-items: center;
          gap: 8px;
          justify-content: center;
        }

        .btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .btn-primary {
          background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
          color: white;
        }

        .btn-primary:hover:not(:disabled) {
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(102, 126, 234, 0.4);
        }

        .btn-with-icon {
          width: 100%;
          margin-top: 12px;
        }

        .status-badge {
          margin-top: 16px;
          display: inline-block;
          padding: 8px 16px;
          background: #d1fae5;
          color: #065f46;
          border-radius: 20px;
          font-size: 0.9rem;
          font-weight: 600;
        }

        .query-input-container {
          display: flex;
          flex-direction: column;
        }

        .textarea {
          width: 100%;
          padding: 14px;
          font-size: 1rem;
          border: 2px solid #e5e7eb;
          border-radius: 8px;
          resize: vertical;
          font-family: inherit;
          transition: border-color 0.2s;
        }

        .textarea:focus {
          outline: none;
          border-color: #667eea;
        }

        .textarea:disabled {
          background: #f9fafb;
          cursor: not-allowed;
        }

        .divider {
          display: flex;
          align-items: center;
          text-align: center;
          margin: 24px 0;
          color: #9ca3af;
          font-weight: 600;
        }

        .divider::before,
        .divider::after {
          content: '';
          flex: 1;
          border-bottom: 1px solid #e5e7eb;
        }

        .divider span {
          padding: 0 16px;
        }

        .voice-container {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
        }

        .btn-voice {
          background: white;
          border: 2px solid #667eea;
          color: #667eea;
          min-width: 200px;
        }

        .btn-voice:hover:not(:disabled) {
          background: #667eea;
          color: white;
        }

        .btn-recording {
          background: #ef4444;
          border-color: #ef4444;
          color: white;
          animation: pulse 1.5s ease-in-out infinite;
        }

        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.8; }
        }

        .recording-indicator {
          display: flex;
          align-items: center;
          gap: 8px;
          color: #ef4444;
          font-weight: 600;
        }

        .recording-dot {
          width: 8px;
          height: 8px;
          background: #ef4444;
          border-radius: 50%;
          animation: blink 1s ease-in-out infinite;
        }

        @keyframes blink {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.3; }
        }

        .loading-container {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 16px;
          padding: 40px;
        }

        .spinner {
          width: 40px;
          height: 40px;
          border: 4px solid #e5e7eb;
          border-top-color: #667eea;
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }

        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        .result-item {
          margin-bottom: 24px;
        }

        .result-item strong {
          display: block;
          margin-bottom: 8px;
          color: #374151;
          font-size: 0.95rem;
        }

        .query-text {
          padding: 12px;
          background: #f9fafb;
          border-left: 3px solid #667eea;
          border-radius: 4px;
          margin: 0;
        }

        .sql-code {
          display: block;
          padding: 12px;
          background: #1f2937;
          color: #10b981;
          border-radius: 8px;
          font-family: 'Courier New', monospace;
          font-size: 0.9rem;
          overflow-x: auto;
        }

        .placeholder-text {
          text-align: center;
          color: #9ca3af;
          padding: 40px;
        }

        .error-message {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 16px;
          background: #fee2e2;
          color: #991b1b;
          border-radius: 8px;
          border-left: 4px solid #ef4444;
        }

        .error-message .icon {
          width: 20px;
          height: 20px;
          flex-shrink: 0;
        }

        .success-message {
          padding: 12px;
          background: #d1fae5;
          color: #065f46;
          border-radius: 8px;
          margin-bottom: 16px;
          font-weight: 500;
        }

        .table-container {
          overflow-x: auto;
          margin-top: 12px;
        }

        table {
          width: 100%;
          border-collapse: collapse;
          border-radius: 8px;
          overflow: hidden;
        }

        th, td {
          padding: 12px;
          text-align: left;
          border-bottom: 1px solid #e5e7eb;
        }

        th {
          background: #f9fafb;
          font-weight: 600;
          color: #374151;
          font-size: 0.9rem;
          text-transform: uppercase;
          letter-spacing: 0.05em;
        }

        tr:hover {
          background: #f9fafb;
        }

        tr:last-child td {
          border-bottom: none;
        }

        @media (max-width: 640px) {
          .header h1 {
            font-size: 1.8rem;
          }

          .upload-area {
            flex-direction: column;
          }

          .file-label {
            width: 100%;
          }
        }
      `}</style>
    </div>
  );
}

export default App; 