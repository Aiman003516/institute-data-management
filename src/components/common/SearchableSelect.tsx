// src/components/common/SearchableSelect.tsx
import React, { useState, useEffect, useRef } from 'react';

interface Option {
    value: string;
    label: string;
}

interface SearchableSelectProps {
    options: Option[];
    value: string; // The selected value (ID)
    onChange: (value: string) => void;
    placeholder?: string;
    disabled?: boolean;
}

const SearchableSelect: React.FC<SearchableSelectProps> = ({ options, value, onChange, placeholder = 'بحث أو اختيار...', disabled = false }) => {
    const [isOpen, setIsOpen] = useState(false);
    const [inputValue, setInputValue] = useState('');
    const wrapperRef = useRef<HTMLDivElement>(null);

    // Effect to set the display text when the selected value changes from the parent
    useEffect(() => {
        const selectedOption = options.find(option => option.value === value);
        setInputValue(selectedOption ? selectedOption.label : '');
    }, [value, options]);

    const filteredOptions = inputValue
        ? options.filter(option =>
            option.label.toLowerCase().includes(inputValue.toLowerCase())
        )
        : options;

    const handleSelect = (option: Option) => {
        onChange(option.value);
        setInputValue(option.label);
        setIsOpen(false);
    };

    // When the user types in the input
    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        setInputValue(e.target.value);
        if (!isOpen) {
            setIsOpen(true);
        }
    };
    
    // Handle clicks outside the component to close the dropdown
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (wrapperRef.current && !wrapperRef.current.contains(event.target as Node)) {
                setIsOpen(false);
                // Revert to the selected value's label if the input is invalid
                const selectedOption = options.find(option => option.value === value);
                setInputValue(selectedOption ? selectedOption.label : '');
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [value, options]);


    return (
        <div className="relative" ref={wrapperRef}>
            <input
                type="text"
                value={inputValue}
                onChange={handleInputChange}
                onFocus={() => !disabled && setIsOpen(true)}
                placeholder={placeholder}
                disabled={disabled}
                className={`w-full p-1.5 text-sm border rounded bg-white text-right ${disabled ? 'bg-gray-100 cursor-not-allowed' : ''}`}
            />

            {isOpen && (
                <div className="absolute z-10 w-full mt-1 bg-white border border-gray-300 rounded-md shadow-lg">
                    <ul className="max-h-60 overflow-y-auto">
                        {filteredOptions.length > 0 ? (
                            filteredOptions.map(option => (
                                <li
                                    key={option.value}
                                    onClick={() => handleSelect(option)}
                                    className="px-3 py-2 text-sm text-gray-700 hover:bg-delft-blue hover:text-white cursor-pointer"
                                >
                                    {option.label}
                                </li>
                            ))
                        ) : (
                            <li className="px-3 py-2 text-sm text-gray-500">لا توجد نتائج</li>
                        )}
                    </ul>
                </div>
            )}
        </div>
    );
};

export default SearchableSelect;